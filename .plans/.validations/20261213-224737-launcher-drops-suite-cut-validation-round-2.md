# Validation round 2: 20261213-224737-launcher-drops-suite-cut.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `20261213-224737-launcher-drops-suite-cut-validation-claude-2.md`
- Codex (validate-plan): ON — APPROVE WITH CHANGES — `20261213-224737-launcher-drops-suite-cut-validation-codex-2.md`

## Regressions (round 1 edits)

None. Checked the diff of `-pre-round-1.md` → `-pre-round-2.md`: F1–F6 landed in Step 6, Step 7, Step 8, Step 11 and How to verify; no step numbers moved; Affected files already listed every touched file.

## Findings

| ID | Validator | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| F7 | Codex (blocking) | Step 8 | The cleanup assert on the suite-output `rm -f` line (`fresh-sessions.test.mjs:311`) is not named; it fails after Step 4 | VALID | Step 8 names both `-suite-full.out` asserts and the `const cleanup` line (also Claude F11) |
| F8 | Codex (blocking) | Step 12, How to verify | The leftover grep exits 1 on success and 0 on a leftover, so it is not a gate | PARTIALLY VALID | Kept the grep as a quick look, with exit 2 named as a failure; added a real gate to the Step 8 test: it reads `contracts.md`, `lessons.md`, `phase-fast.md` and the template `run-report.selftest.mjs`, asserts none holds the leftover strings, and throws on a missing file (Codex edge case: a search error must fail) |
| F9 | Codex (should fix) | Step 2 | The forward-rule comment of `next_fresh_phase()` still names the suite cut | VALID | Step 2 gives the new sentence |
| F10 | Claude (should fix) | Step 8 | The replaced range also holds the "newest cut line wins" comment and two step-cut asserts | VALID | Step 8 keeps them |
| F11 | Claude (should fix) | Step 8 | Stale comment about a live suite and unused `const cleanup` | VALID | Step 8 changes the comment and removes the const |
| F12 | Claude (should fix) | Step 6 | Where the PIDFILE line goes in the fake claude | VALID | After the `STRICT prompt` line, before the act `case` |
| F13 | Claude (should fix) | Step 7 | Unused imports `execFileSync`, `pipelineBash` in the renamed file | VALID | Step 7 removes them |
| F14 | Claude (should fix) | Step 4 | "delete the comment … →" means replace | VALID | Wording fixed |
| F15 | Claude (edge case) | Step 9 | An old finish suite cut line (`RUNNING;1;;finish`) should also end the chain | VALID | Added to Step 9 (a) and to Tests |

Found by one validator only: F7 (both, Claude as F11 part), F8, F9 (Codex); F10, F12–F15 (Claude).

## Validation response

- Accepted: F7, F9–F15; F8 partially (the grep stays as a quick look; the gate moved into the Step 8 test).
- Rejected: none.
- Raised before: 0.
- Owner decisions: none.
- Round 2 is the last round (`--max-rounds 2`); step e ran.

## Final edits check

Diff `-pre-round-2.md` → plan, read hunk by hunk:

- Step 2, 4, 6, 7, 8, 9, 12 and Tests hunks each do what their finding asked; no step number changed; no citation by line was added to the plan.
- Fix made during the check (Tests section): the first draft of the finish-cut bullet said the old code also ended the chain; `next_fresh_phase()` (old) prints `suite:finish` for it (rank 4 ≥ max 0), so the bullet now says the case fails on the old code.
- Fix made during the check (Step 8): the source-file paths were given as "from `SKILL`, as the pilot test does"; `SKILL` is `skills/bootstrap-project` (`test/bootstrap-project-helpers.mjs`), so the step now gives `path.join(SKILL, 'references/contracts.md')` style paths.
- Fix made during the check (Step 6): the fake check-slot and suite-mark texts keep an `execFileSync` import and a `ps` call with no reader after the removals; the step now drops them.
- Checked: the new source-file assertion strings do not occur in the new texts that Steps 5 and 11 write (`contracts.md` uses "also while no session runs" and "no unit suite of its own").
- Unresolved: none.
