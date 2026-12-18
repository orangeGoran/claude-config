# Validation round 2 — 20261218-140958-test-stage-base-failures-partial-fallback

- Claude (plan-validator): ON — APPROVE WITH CHANGES (no blocking issue; the round 1 fixes are correct against the source)
- Codex (validate-plan): ON — NEEDS REWORK (3 blocking)
- Regressions from round 1: none. The round 1 hunks were read again (step a). The step references (step 5, steps 11–15) are right, and the allow-rule move reached the decision, step 8, step 9, Wiring, Tests and After the merge.

## Findings

| # | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude | A stale fallback line plus the block of a newer refused Codex step gives a partial step | VALID | `auto-pipeline.sh` `codex_step()` keeps `$last` after the hook checks refuse (`CODEX_RESULT=failed`) | Step 5 (a): `stale fallback line`; test |
| C2 | Claude | Unfixed implement lint errors | PARTIALLY VALID | `phase-implement-test.md` fixes them before `/skill-3-test` runs | Step 5 (b) refuses on the test lint file only; the session's implement lint fix counts as a change of the session (step 12), so the Scoped gate runs |
| C3 | Claude | A failed Codex block can hold only the Result line | VALID | `pipeline-test/SKILL.md` Result rules | Step 11: such a block keeps Summary, Test runs and Lint |
| C4 | Claude | `test/bootstrap-project-check-slots.test.mjs` counts a phrase per skill | VALID | its count of "the row can wait in the test line first" | Step 12 says not to add the phrase; the test file is added to step 16 and How to verify |
| C5 | Claude | `checklist.md` row says codex-step runs only with the codex module | VALID | `checklist.md` codex-step row | Step 17 text |
| C6 | Claude | Give only unit test files to `sort` | VALID | `flakyFiles()` `not a test file` | Step 12 text |
| C7 | Claude | Risk bullet does not name the cost on the Claude side | VALID | — | Context risk bullet |
| C8 | Claude | Duplicate open files (failed + sandbox) | VALID | — | Step 5 (f) and a test |
| X1 | Codex | A base failure with no names on one or both sides is no evidence | VALID (blocking) | `failingTests()` reads node:test markers only; `sortFailures()` `baseNames.size` | Decision rewritten: names on both sides; two `- failed:` reasons; the existing "no names" case changes; tests |
| X2 | Codex | A resumed session can reuse Codex evidence after an earlier session changed the tree | VALID (blocking) | `skill-auto-pipeline/SKILL.md` resume rules | Decision "One partial step per Codex result": a numbered marker `after codex: partial <n>`; `open` refuses it; test of the resumed case |
| X3 | Codex | Step 3 item 2a, item 4 and the red flags still conflict | VALID (blocking) | `skill-3-test/SKILL.md` Step 3 | Step 12 adds narrow exceptions at each place; rendered-text test |
| X4 | Codex | Docs condition differs from the plan's rule | VALID | step 18 against step 12 | Step 18 text aligned |

## Regressions

None.

## Raised before

0.

## Final edits check

The round 2 hunks were read again (`diff` of the pre-round-2 snapshot against the plan). Problems found and fixed:

- **Decisions / step 5 (b2) / step 12 / Tests: the marker order.** The first version compared file positions ("after the last `codex test: started` line"). The session writes into the Timeline section and the launcher appends at the end of the report, so the order is not reliable. Fixed: the marker carries the count of `codex test: started` lines (`after codex: partial <n>`); `open` prints `attempt: <n>` as line 3 (Contracts, step 12, Tests updated; a test for a newer Codex step that does not refuse).
- **Step 11:** the `- failed:` bullet named only the "no base names" case. Fixed to both "cannot be compared" cases.
- **Step 4:** "the new reason" → "the two new reasons".
- **Decisions:** one broken sentence of the marker bullet fixed.

These fixes were checked once more in the same way (positions, step references, Contracts, Tests). No unresolved problem.

## Validation response

Claude found the operational gaps (C1, C3, C4); Codex found the evidence gaps (X1–X3). All 12 findings were VALID or PARTIALLY VALID and were applied. 0 INVALID. Round 2 is the last round (`--max-rounds 2`): status READY (round 2 edits self-checked).
