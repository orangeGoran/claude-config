# Validation round 3: 20261212-234102-scope-since-green-run

- Claude (plan-validator): ON — APPROVE WITH CHANGES (0 blocking, 4 non-blocking, 1 edge note)
- Codex (validate-plan): ON — APPROVE WITH CHANGES (0 blocking, 1 non-blocking)
- Regressions from round 2 edits (step a diff of pre-round-2 → pre-round-3): none (both validators confirmed the round-2 edits; my diff check found no broken citation, step number or propagation gap)

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F27 | Codex NB1 | The Fix round text says a failed run recorded no mark, but a failed Tests only run keeps the green mark | VALID | template `unit-suite.md` Fix round: "(the failed run recorded no mark, so `check full` does not exit 0)"; `suite-mark.mjs` `start` deletes the mark only for a full run | step 4: the sentence names both failure paths; Tests assert it |
| F28 | Claude N1 | The count of "the row can wait in the test line first" (6) breaks if the Tests only bullet repeats it | VALID | `test/bootstrap-project-check-slots.test.mjs` `want['skill-auto-pipeline'] = 6` | step 4: the bullet does not repeat the sentence |
| F29 | Claude N2 | The ship PR-body Verification row placeholder lists only `(suite-mark)` and `(suite-mark covers)` | VALID | template `skill-5-ship/SKILL.md` `### Verification` row | step 5 adds `(suite-mark scope)`; Tests check that row |
| F30 | Claude N3 | Step 2 runs only the plain `--report` call; Tests expects `--only tests` too | VALID | plan step 2 vs Tests last bullet | step 2 adds the `--only tests` call |
| F31 | Claude N4 | The usage case leaves out `flaky full` and `covers e2e` | VALID | — | Tests: both added |
| F32 | Claude edge | Tests only has no "suite full between sessions: exit 1" clause; it is safe only because `start full` deletes the mark | VALID | template `suite-mark.mjs` `start` (`rmSync(mark, …)`); `unit-suite.md` Suite result bullet | step 4: one clause gives the reason |

Found by one validator only: Codex F27; Claude F28–F32. Raised before: none.

## Validation response

- Applied: F27–F32 (non-blocking). No blocking finding this round, so the loop stops after this round.
- Rejected: none. Owner decisions: none.
- Lane check: `full (off: pipeline.fastLane is not set)`, unchanged.

## Final edits check

Diff `pre-round-3` → plan, each hunk checked for its finding, citations, step references and propagation.

- Problem: the first wording of the F29 test ("the ship skill text holds `(suite-mark covers)` or `(suite-mark scope)`") could pass from the new reuse sentence alone, which also holds `(suite-mark scope)`. Fix (Tests, ship bullet): the check reads only `between(skillOf(repo, 'skill-5-ship'), '### Verification', '### Code review')`, the PR-body template, which the reuse sentence is not part of. Checked again: the template file has `### Verification` and `### Code review` in that order (template `skill-5-ship/SKILL.md`, PR-body section).
- Problem: the F27/F32 test bullet named no test. Fix (Tests): it names the test `one full unit-suite run per pipeline run: …`. Checked again: that test holds the Final run, Flaky rule and Fix round parts.
- Unresolved problems: none.
