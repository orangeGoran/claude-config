# Validation round 3: 20261129-154300-project-picker.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (3 blocking, 8 non-blocking)
- Codex (`validate-plan`): ON — NEEDS REWORK (5 blocking, 2 non-blocking)
- Regressions from round 2 edits (step a): none found. The round 2 diff was read hunk by hunk; step references (3, 4, 5, 6a, 10) and the Context / Breaking changes / Tests / Browser test lines matched. The validators found gaps in the new rules (below), not broken text.

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F40 | Codex B1 | A checklist action for another group under a group pick leaves the picker on the old group | VALID | step 6a: switch when the pick is not `''` and not that group; Context; Breaking changes; browser flow |
| F41 | Codex B2, Claude B2 | Step 6a can store `group:undefined` or a removed group | VALID | step 6a: `g` only from `ckGroups(state)`, `scopeSet` only when `g` exists; no group → today's tip; browser flow |
| F42 | Codex B3 | Back/Forward was said to restore the narrow checklist drawer, but the drawer is not in history | PARTIALLY VALID | The drawer was never in the URL (`showChecklist` narrow branch opens `#logpane` only). Claim removed: step 6a says Back/Forward restore the pick, plan and tabs and leave the drawer; browser flow updated |
| F43 | Codex B4 | `setProjScope` clears `selected` without `applyView()`; a Board panel stays | VALID | step 3 calls `applyView()`; on the Board the panel closes (`selected = null`); browser flow |
| F44 | Codex B5 | `?checklist=` with `view=board` would only filter the Board | VALID | step 13 keeps the one `showChecklist(ckq)` call (it closes the Board); browser flow |
| F45 | Claude B1 | The narrow `showChecklist` branch returns before `renderEmptyDetail()`, so `scopeKey` stays stale | VALID | step 6a sets `scopeKey = null` first; 390 px browser flow |
| F46 | Claude B3 | The test "the page: the first paint and Back reveal and scroll to the open plan" matches `readUrl\(\);` in the `popstate` listener | VALID | step 4 keeps the line layout and updates the pattern to `readUrl\(false\);`; Affected files; Breaking changes |
| F47 | Claude N1 | `boardWithTag` through `setProjScope('', 'auto')` reloads the plan and rewrites history | VALID | step 10 uses `scopeSet('')` |
| F48 | Claude N2 | `?checklist=` in pick mode pushes an extra entry | VALID | resolved by F44 (no pick mode there) |
| F49 | Claude N3 | `popovertarget` plus a click listener toggles twice; ✕ inside the button | VALID | `#scopeBtn` uses `popovertarget` only; ✕ is the sibling `#scopeClr` in `.scopebox`; steps 9, 14, 16; Wiring |
| F50 | Claude N4 | `lanesAllBusy` not declared | VALID | step 11 declares it next to `lanesRuns` |
| F51 | Claude N5 | `setProjScope` reloads the plan text when the plan stays in scope | VALID | step 3: `renderDetail(false)` when `selected` did not change |
| F52 | Claude N6 | On the Board, an out-of-scope panel plan is replaced by the first tab | VALID | step 3: on the Board `selected = null` (the panel closes) |
| F53 | Claude N7 | Docs lines in **Board** ("every plan of every project") and **Pull requests** (the address bar) not listed | VALID | Affected files (docs line) |
| F54 | Claude N8 | Step 6 must not break the line layout matched by the first-paint test | VALID | step 6 says to insert directly after `state = next;` and keep those lines |
| F55 | Codex NB1 | Record the browser results | VALID | Browser test: an Evidence line |
| F56 | Codex NB2 | `dash-scope` vs `proj` encoding of all projects | VALID | Contracts line |

Only Claude found: F45–F47, F49–F54. Only Codex found: F40, F42–F44, F55, F56. Both: F41.

## Validation response

- Accepted and applied: F40, F41, F43–F56; F42 partially (the wrong claim removed).
- Rejected: none.
- Owner decisions: none needed.
