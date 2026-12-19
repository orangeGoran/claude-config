# Validation round 4: 20261219-162943-ab-judge3-leak-start-folders

Second run of the validation, round 2 of this run (the last, `--max-rounds 2`).

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-4.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-4.md`

## Regressions (step a, diff pre-round-3 → pre-round-4)

- R1 REGRESSION (raised by both validators, F1 below): Step 12 said "every collected failure", which is weaker than the round 3 decision "every result that fails it". Fixed this round.

## Findings

| # | By | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | Step 12 drops on "every collected failure"; uncollected fails (shape, load, missing, skip) of another result would vanish from its score | VALID (`passesUnit()`, `scoreResult()` in `judge3.mjs`) | Step 12 and the decision: failing results by `passesUnit()`; a fail with no collected item keeps the test; 4 mixed tests added |
| F2 | Claude B2 | With the results one level down (`results/r<k>/`), a Codex wording check working from a result folder gets the #405 false leak hit again | VALID (`leakScan()` clearing rule) | Layout `r<k>/` at the top of the temp folder; `STAGE_STARTS.wording` = `tests`, `r1`–`r5`; leak test from `r1/` added (option a) |
| F3 | Codex B2 | After #403 merges, the wording extract leaves out the submodules that the target triage includes | VALID (#403 plan, the decision on `base/` and `code/` submodules) | Context overlap: the wording extract follows the triage's `code/` submodule handling; the second plan to merge passes the same argument and adds a submodule-evidence test (cannot be tested before #403 exists) |
| F4 | Codex S1 | An old triage can be reused after the prompt change when a new suite has the same `suiteHash` | VALID (`triageFailures()` reuse keys) | Triage and wording stage store `promptHash` and reuse only with the same one; test added |
| F5 | Claude S, Codex S2 | The runbook claims the metrics hold the Codex effort | VALID (`v3Metrics()` stores `models` only) | Runbook step 3: the owner confirms the effort |
| F6 | Claude S | The symlink test can pass without the path check (an unreadable file is caught by `readText()`) | VALID (`readText()` catches) | Outside file stays readable with the right quote |
| F7 | Claude S | Step 11 should say A is never collected | VALID | Added |
| F8 | Claude S | A `--variants` subset call makes wording drops hold only for its results | VALID | Decision names it (the existing subset rule, `v3 stale`) |
| F9 | Claude S | The `refreshV3Leak()` sentence sits in a judge3 test bullet | VALID | Moved to the rescan bullet |
| F10 | Claude S | The wording session cost is not measured | VALID | Runbook step 6 marks it as an estimate |
| F11 | Claude S | The exact-name rule protects only backticked names | VALID | Decision states the limit |
| F12 | Codex (non-blocking) | #290 facts not verified | RAISED BEFORE (round 1, F12) | No change |

Only Claude found F2, F6–F11; only Codex found F3, F4; both found F1 and F5.

## Validation response

Applied: F1–F11. Raised before: F12.

## Final edits check

- Read the diff pre-round-4 → plan hunk by hunk.
- One problem found and fixed: the Contracts section did not list the new `promptHash` of the triage and wording `metrics.json` (Step 6, Step 10). Fixed in Contracts (two bullets).
- A typo in the decision ("the trace") fixed to "the triage".
- Cross-references: steps keep numbers 1–23; "Step 3" and "Step 6" references still point at the right steps. No `results/` path is left (`grep -c` gives 0) after the layout change; the decision, Steps 1, 8, 10, 20, 22, Tests and the hidden-rule text name `r<k>/`.
- Propagation: the drop rule reached the decision, Step 12 and Tests; the layout reached the decision, Step 1, Step 10, metrics and judge3 tests, the docs step; `promptHash` reached the decision, Steps 6 and 10, Contracts and Tests.
- Lane check after the edits: `full (R1 size: 16 files, limit 4)`, unchanged.
- Unresolved: none.

Status: READY (round 4 edits self-checked).
