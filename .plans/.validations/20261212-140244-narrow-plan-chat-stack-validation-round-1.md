# Validation round 1: 20261212-140244-narrow-plan-chat-stack

- Claude: ON (APPROVE WITH CHANGES) — `20261212-140244-narrow-plan-chat-stack-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `20261212-140244-narrow-plan-chat-stack-validation-codex-1.md`
- Regressions: none (first round of the run)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | `--chatw` from `initChatPanel()` (panel.js) is about full width when stacked; `#toasts` (toasts.css) and `#mergedcard` (merged.css) use `right:calc(var(--chatw, 0px) + 16px)` and go past the left edge; the sibling plan side-pane-left-of-chat reads it too | VALID (checked panel.js:6-8, toasts.css:3, merged.css:2, sibling plan step 1) | `body:not(.boardview) { --chatw:0px !important; }` in the block; Context, Decisions, Breaking changes, a unit test, a browser sibling check |
| F2 | Claude + Codex (blocking) | The Board with a plan open: `body.bpanel:not(.review) section#detail { flex:0 0 clamp(380px,…) }` (board.css) is more specific and breaks in a column | VALID (board.css:36-37, board.js:55-56) | All rules scoped with `body:not(.boardview)`; Board left out (decision), unit test that every rule is scoped, browser check: Board unchanged |
| F3 | Claude (blocking) | `grep -n "flex-direction:column" panel.css` already matches on main (panel.css:3) | VALID | The grep names the exact new rule text |
| F4 | Codex (blocking) | Browser test setup not isolated (real HOME), no `/api/state` ownership check | VALID (apps/dashboard/AGENTS.md test-dashboard rule) | Account and data follows the plans-dashboard profile notes: throwaway HOME, ownership check before clicks, stop by PID |
| F5 | Codex | Static tests do not assert the flex split | VALID | Tests assert `flex:0 0 55%` and `flex:1 1 0` |
| F6 | Codex | No check at 600 / 601 px | VALID | Widths line adds 600 and 601 px |
| F7 | Codex | Old-app baseline not reproducible | PARTIALLY VALID — the profile notes define the old app on 4899 | Account and data names the notes and the same made-up data |
| F8 | Claude | Width figure 342 px is wrong; about 324 px | VALID (panel-frame.css padding and icon-bar margin) | Context figure corrected with its sum |
| F9 | Claude | Deviation `width:auto` vs `100%` not explained | VALID | Deviation line added |
| F10 | Claude | Test block search can hit other 600 px blocks | VALID (base.css, activity-bar.css, review.css, guide.css) | Test finds the rule, then `lastIndexOf` of the media opener |
| F11 | Claude + Codex | Edge cases: short window, plan list open at narrow, plan switch then widen, checklist resize | VALID | Browser test Edge cases list |

Only Claude found F1, F3, F8–F10. Only Codex found F4–F7. Both found F2.

## Validation response

Accepted: F1–F6, F8–F11. Partially accepted: F7. Rejected: none. Owner questions: none (the Board scope and the toast place are safe engineering choices, recorded under Decisions taken for the owner).
