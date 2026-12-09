# Validation round 2: 20261209-025957-finish-without-second-suite

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-2.md`
- Codex: ON (APPROVE WITH CHANGES, 0 blocking) — `-validation-codex-2.md`
- Regressions from round 1 edits: none (both validators confirm all 14 round-1 fixes landed; own diff check of pre-round-1 → pre-round-2 found no broken citation or step number)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | Step 4 puts finish text into the Suite cut paragraph, which renders without the decision-sheet module (`skill-auto-pipeline/SKILL.md:157`; test `module off: no finish step …` forbids `skill-6-finish`) | VALID | Step 4 keeps the paragraph neutral and adds a `@@IF MOD_DECISION_SHEET@@` line; step 5 asserts no `finish final run`/`skill-6-finish` in the module-off render |
| F2 | Claude N1 | `grep "suite:\$phase"` cannot fail (`auto-pipeline.sh:621`) | VALID | How to verify greps `in "suite:$phase")` |
| F3 | Claude N2 | `--start-at=finish` line says item 7.5 | VALID | Step 5 adds a pointer to (e) |
| F4 | Claude N3 | item 7.6 assumes `PR OPEN` or a stop state | VALID | Step 5: a finish suite cut ends the session, item 8 does not run |
| F5 | Claude N4 | step 9 has a literal `…` in the cut line | VALID | Full line and Suite gate written out |
| F6 | Claude N5 | Breaking changes bullet gives the wrong mechanism (resume = new chain) | VALID | Bullet rewritten: the skill-text per-phase check is the change |
| F7 | Claude N6 | only one pinned string breaks in step 5 | VALID | Step 5 corrected |
| F8 | Claude N7 | Part 1 Timeline reason must not copy the scope line | VALID | Fixed reasons in step 7 |
| F9 | Claude (logic note), Codex N2 | Goal omits the missing/unusable result and test-review exceptions | VALID | Goal and release note list them |
| F10 | Codex N1 | no decision policy: Parts 1 and 2 may have no `done` line, so the direct re-entry fails | VALID | Re-entry condition is Part 3's `done` line only (Decisions, step 6) |
| F11 | Codex N3 | "at most two suite cuts" contradicts the resumed-chain case | VALID | Decision now says "at most one per phase" |

Found by one validator only: F1–F8 (Claude); F10, F11 (Codex). Both: F9.

## Validation response

All 11 findings VALID and applied. No owner decision needed. Round 2 is the last round (`--max-rounds 2`) and had an accepted blocking fix (F1), so the final edits check ran.

## Final edits check

Diff of pre-round-2 → plan read hunk by hunk. Propagation fixes made in this check:
- Tests › Unit tests: the rendered-text bullet said the Suite cut paragraph names `finish final run`; changed to the decision-sheet line (matches step 4).
- Tests › Unit tests: the module-off assert now also names `finish final run` and `skill-6-finish` (matches step 5).
- Step 13: the release note lists the same exceptions as the Goal.
Step numbers did not change; every `step <n>` reference still points at the right step. Unresolved problems: none.
