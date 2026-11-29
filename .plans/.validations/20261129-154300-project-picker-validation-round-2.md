# Validation round 2: 20261129-154300-project-picker.md

- Claude (`plan-validator`): ON — NEEDS REWORK (2 blocking, 13 non-blocking)
- Codex (`validate-plan`): ON — NEEDS REWORK (4 blocking, 1 non-blocking)
- Regressions from round 1 edits (step a): none found. Round 1 was a full rewrite; the step references (steps 7, 10, 15) and the Breaking changes / Affected files lines were checked again and match.

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F21 | Claude B1 | `scopeKey` is set only in `renderDetail()`; paths that empty the main area keep the old key, so reopening the same plan after a pick does not switch | VALID | `renderEmptyDetail()` sets `scopeKey = null` (steps 5, 8); browser flow |
| F22 | Claude B2 | Under a single-project pick, `showChecklist()` ends in `renderEmptyDetail()` which shows no checklist: the group bar, ⋯ Checklist, `toggleChecklist`, the group form and the `?checklist=` fallback do nothing | VALID | step 6a: `showChecklist` switches a single-project pick to the group; Context rule, Breaking changes, docs line, browser flow |
| F23 | Codex B1, Claude N1 | The group-pick branch returns before the picker redraw; the narrow `showChecklist` path skips `syncUrl()` | VALID | step 3: `scopeSet` runs before the branch; step 6a: `syncUrl()` in the narrow branch |
| F24 | Codex B2 | An explicit "All projects" entry has no `proj`, so a reload restores another stored pick | VALID | `proj=*` for all projects, `syncUrl()` always writes `proj` (`scopeToUrl`); Contracts, step 1, step 4, unit test, browser flow |
| F25 | Codex B3, Claude N3 | The switch in `renderDetail()` does not redraw the Board | VALID | step 5 calls the shared `scopeSet()` (redraws picker, sidebar, tabs, Board); browser flow |
| F26 | Codex B4 | `boardWithTag` sets `projScope` directly; picker and tabs stay stale | VALID | step 10: `setProjScope('', 'auto')`; browser flow |
| F27 | Claude N2 | `scopePush` is not cleared when `sel` also changes or on the early return | VALID | step 4: every `syncUrl()` clears `scopePush` |
| F28 | Claude N4 | Esc in the picker also closes the drawer/plan | VALID | step 9: the Esc handler returns early while `#scopemenu` is open |
| F29 | Claude N5 | `boardWithTag` comment says "not saved" | VALID | step 10 rewrites the comment |
| F30 | Claude N6 | The new `ckOn` rule drops `!selected && !boardOn` | VALID | step 7 keeps the condition |
| F31 | Claude N7 | `find(selected).project` has no guard | VALID | step 3: `const p = selected && find(selected)` |
| F32 | Claude N8 | `#suggestAll` title still says "across all projects" | VALID | step 11 sets the title per pick |
| F33 | Claude N9 | The Board's `#bq` keeps the old placeholder | VALID | step 12 |
| F34 | Claude N10 | `app.css` first header comment and `#onbtitle` still say "Plans" | VALID | steps 14, 16 |
| F35 | Claude N11 | How the test cuts `boardFLoad` out of the page | VALID | Tests: the `pick` pattern and regex |
| F36 | Claude N12 | `--hdl` has no first value; a wider dragged sidebar makes `--hdsw` positive again | VALID | step 16: start values, then measured; the comment names the dragged-sidebar case |
| F37 | Claude N13 | A group pick on the Board closes the Board, against Q2A | VALID | Context: on the Board a group pick only filters; step 3 checks "the Board off"; browser flow |
| F38 | Codex NB1 | Add the browser test to "How to verify" | INVALID | "How to verify" holds commands only (skill-1-plan Step 3.5: a command must exist in AGENTS.md **Commands** or be a plain tool); the Browser test section is run by `/skill-3-test`, which reads that section |
| F39 | Codex edge case | Pick a scope while `selected` points to a removed item | VALID | same fix as F31 |

Only Claude found: F21, F22, F27–F37. Only Codex found: F24, F26, F38.

## Validation response

- Accepted and applied: F21–F37, F39.
- Rejected: F38 (evidence above).
- Owner decisions: none needed. F22 and F37 follow the owner rules (checklist for a group; the Board follows the picker) and are listed in the plan's Context so the owner can overrule them.
