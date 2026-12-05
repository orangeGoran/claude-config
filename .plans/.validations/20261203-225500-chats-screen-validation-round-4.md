# Validation round 4 — 20261203-225500-chats-screen.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `.plans/.validations/20261203-225500-chats-screen-validation-claude-4.md`
- Codex: ON — NEEDS REWORK — `.plans/.validations/20261203-225500-chats-screen-validation-codex-4.md`
- Regressions from round 3 (diff `pre-round-3` → `pre-round-4` read): none. The old "`renderDetail(true)` switches to Plans" wording is gone from every section. Raised before: 0.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | the page start has no plan draw to replace; `drawScreen()` there would show the welcome page | VALID | the start runs `readUrl(true)`, "loading plans…" and `refresh()`; `renderEmptyDetail()` shows onboarding on an empty state | step 10: the start calls only `applyScreen()`; D6; test |
| F2 | Codex (blocking) | the refresh's "pick follows the open plan" rule moves the pick back on Chats | VALID | refresh: `if (sp && !scopeHas(projScope, sp.name, state)) { projScope = scopeFor(…) }` | D6 and step 11: that line runs only on Plans; `setProjScope()` keeps its saved-plan line; test; browser test |
| F3 | Codex (blocking) | `chatJump()` opens Files changed with `renderDetail(false)` | VALID | `chatJump()` | in the `toPlans()` list; test; browser test note |
| F4 | Codex (blocking) | an empty `state` is not "not loaded"; use `firstPaint` | VALID | `let lastStateRaw = '', firstPaint = false` and `firstPaint = true` after the first answer | D15; test; browser test |
| F5 | Codex | D2 claims a before / after time comparison that step 21 does not make | VALID | step 21 (round 3) measures the new code only | D2 wording |
| F6 | Claude | `toPlans()` must read only `screenNow` | VALID | `renderDetail()` switches to the Dashboard from Insights | step 10; test |
| F7 | Claude | `openRunLink()` has `selected =` and the draw on two lines | VALID | `openRunLink()` | named in the test |
| F8 | Claude | two `data-sopen` handlers (Scout drawer, checklist) | VALID | both handlers exist | D6 list; test |
| F9 | Claude | order in `openSession()` / `openFromAlert()`; `scoutAct()` after its `await` | VALID | D7 versus step 11 wording | D6 order; step 11 |
| F10 | Claude | the refresh skips the detail draw while the owner types | VALID | `typing` check before `renderDetail(false)` | step 14: explicit calls before the check |
| F11 | Claude | a stale "Chats section" comment | VALID | comment above the new-session start | step 17 |
| F12 | Claude (edge) | ⌃W / `closeSession` hook and `goHome()` on Chats; `ckmain` root; PR link in a conductor chat | VALID | `closeSession()`, `goHome()`, `renderChecklist()` `showing()` check | D6; step 14; tests; browser test |

Only Claude found F1, F6–F12. Only Codex found F2–F5.

## Validation response

All findings are in the plan. None needed an owner decision.

## Final edits check

Read `diff -u pre-round-4 → plan`. Each hunk does what its finding asked. Citations: the named functions (`openRunLink`, `startTour`, `scoutAct`, `openFromBoard`, `chatJump`, `closeSession`, `goHome`, `firstPaint`) exist in `apps/dashboard/page/app.js`. Cross-references: steps 10, 11, 14, 17 and 21 are named correctly. Propagation: one problem found and fixed: the Affected files line still listed `showChecklist()` / `openBoard()` as places of "the gate" and called `chatGroups()` pure; it now names `drawScreen()`, `closeSession()` / `goHome()` and "the helper block". Unresolved: none.
