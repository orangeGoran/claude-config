# Validation round 4: 20261129-154300-project-picker.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (2 blocking, 5 non-blocking)
- Codex (`validate-plan`): ON — NEEDS REWORK (3 blocking, 1 non-blocking)
- Regressions from round 3 edits (step a): none. Claude confirmed no recursion, one history entry per pick, and that the `popstate` test pattern still matches; the findings below are gaps in the rules, not broken text.

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F57 | Codex B1 | Steps 6a and 13 disagree on `?checklist=` under "All projects" | VALID | Context + step 13: a `?checklist=` link always picks its group (`scopeSet`), also from "All projects"; browser flow `/?proj=*&checklist=…` |
| F58 | Codex B2, Claude B2 | `/?view=board&checklist=…` pushes a history entry (`showChecklist` clears `boardOn`, `syncUrl` pushes on a `view` change) | VALID | step 13 sets `urlReplaceNext`; step 4: `syncUrl()` replaces while it is set and clears it; flow checks wide and narrow |
| F59 | Codex B3 | A project lanes request can clear `lanesAllBusy` while the all-projects request runs | VALID | step 11: only the `'*'` request clears the flag; browser flow |
| F60 | Claude B1 | The narrow drawer reads `checkGroup` (`renderChecklist` → `ckPick`), which step 6a never set | VALID | step 6a sets `checkGroup = g` and saves `dash-check-group` before both branches; 390 px flow |
| F61 | Codex NB1 | The fixture has one group, but a flow needs two | VALID | fixture adds `beta-web` in `beta-product`; flow rewritten |
| F62 | Claude N1 | Step 8 says "plain text", a flow expects the group tip | VALID | step 8: today's text plus the tip when `groupOffer` allows it |
| F63 | Claude N2 | Step 13 fallback wording differs from step 6a | VALID | step 13 refers to step 6a |
| F64 | Claude N3 | `setProjScope`'s `'auto'` mode has no caller | VALID | `setProjScope(v)` has one mode (the owner's pick); all callers updated (steps 3, 7, 9) |
| F65 | Claude N4 | Docs line "With no plan open, the right area shows the checklist of the group you picked last." becomes wrong | VALID | Affected files (Groups and the checklist) |
| F66 | Claude N5 | A project-pick ⚡ has no busy guard | VALID | step 11 states it has none, as the per-project ⚡ of today |

Only Claude found: F60, F62–F66. Only Codex found: F57, F59, F61. Both: F58.

## Validation response

- Accepted and applied: F57–F66.
- Rejected: none.
- Owner decisions: none needed. F57 follows the owner rule that a notification link opens its project or group.

## Final edits check

Round 4 is the last round, so no validator read these edits. Checked with `diff -u .plans/.validations/20261129-154300-project-picker-pre-round-4.md .plans/20261129-154300-project-picker.md`:

- Citations: the step numbers named in the edits (step 4, 6a, 11, 13) point at the right steps; the docs line quoted in Affected files matches `docs/plans-dashboard.md` (Groups and the checklist).
- Cross-references: no `'pick'`, `'auto'`, `how ===` or `, how)` text is left (`grep` gave no match); `setProjScope(v)` callers in steps 7 and 9 use one argument.
- Propagation: the `?checklist=` rule is in Context, step 13, Breaking changes, Affected files (docs) and the browser flows; `urlReplaceNext` is in steps 4 and 13; the `lanesAllBusy` rule is in step 11 and a flow.
- Fix made during this check: the browser flow for "another group" was hard to follow (it asked to click a group bar that the pick hides). Rewritten (Browser test → Flows): under "All projects" the `beta-product` bar sets the stored checklist group, then pick `acme-web` and use ⋯ → Checklist; the picker, sidebar and checklist show `acme-product` (this tests F60).
- Unresolved problems: none.
