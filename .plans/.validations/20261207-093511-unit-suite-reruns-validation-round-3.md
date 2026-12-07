# Validation round 3 — 20261207-093511-unit-suite-reruns

Round 1 of this run (the plan was rewritten for the owner answers 1B, 2A, 3A of 2026-12-07; rounds 1–2 validated the older `pipeline.fullPaths` version).

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-3.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-3.md`)
- Regressions: none (first round of this run, no diff).

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | `TEST_FILE_RE` also picks `.plans/` and `changelog.d/` files, Jest snapshots and fixtures | VALID (`git ls-files` shows `.plans/done/…-per-test.md`) | Test files exclude `ignored()` paths and need a code extension (`TEST_EXT_RE`); self-test added |
| F2 | Claude B2 | Ship Step 3 says a flaky test is a failure (`skill-5-ship/SKILL.md:134`) | VALID | Step 6 adds the flaky-pass exception; test assertion |
| F3 | Claude B3 | Finish writes the PR body before the Final run | VALID (`skill-6-finish` Part 4 items 2–4) | Final run is the first item of Part 4; test checks the order before `--body-file` |
| F4 | Codex B1 | The flaky rule must account for every failure of the run | VALID | Decision + step 4: counts must match, no error or crash outside a test file; else failed |
| F5 | Codex B2 | An indirect test that fails because of the change can pass alone and count as flaky | PARTIALLY VALID | The owner's 2A defines "untouched"; written as a known limit (report and PR body name each `flaky:` file, CI runs the suite again; a file that fails again is never accepted). No redesign |
| F6 | Codex B3 | The e2e wrap cannot point at the unit-only Final run | VALID | Step 4 names `start e2e` / `record e2e`, no Flaky rule; test assertion |
| F7 | Claude S, Codex S1 | `skill-auto-pipeline` item 2 still says "one full run as evidence"; `skill-2-implement` lines 36 and 68 name `/skill-3-test` Step 3 | VALID | Step 4 and new step 5a; Affected files; tests |
| F8 | Claude S | `main()` resolves `--report` before `try` (`suite-mark.mjs:320`) | VALID | Step 1 resolves the paths only for commands with `--report` |
| F9 | Claude S | `checklist.md:75` says "the five `suite-mark` rows" | VALID | Step 9 and Affected files: seven |
| F10 | Claude S | `finish part 3: skipped (mergeable)` is not a `done` line, so a resume runs Part 3 again (`skill-6-finish/SKILL.md:51`) | VALID | The line is `finish part 3: done (not merged: mergeable, …)`; example, tests and step 12 updated |
| F11 | Claude S | Order of the Flaky rule and the item 2a infra retry | VALID | Decision: Flaky rule first, then item 2a (no record) |
| F12 | Claude S | No fix round after a failed Final run | VALID | Decision + step 4 Fix round; finish Part 4 names it |
| F13 | Claude S | Runner file names (`file:///`, package-relative); no `node --test` markers | VALID | `flaky full` normalizes names; Contracts; step 5 adds `node --test` markers; self-tests |
| F14 | Claude S | Smaller: too-many fixture key, the question's source, Evidence 1 source | VALID | Fixture uses `shared` in 4 fillers; the question quotes the owner's request; Evidence 1 says where it comes from |
| F15 | Codex S2 | `grep -c` passes for duplicates | VALID | The two `grep -c` lines removed from How to verify; the template tests assert "exactly once" |

Only Claude found: F1–F3, F8–F14. Only Codex found: F4–F6, F15. Both: F7.

## Validation response

All blocking findings applied; F5 as a stated limit of the owner's 2A definition (changing it would be an owner decision). The open owner question (a changed file with no test in the test and verify steps) stays.

## Final edits check

Not run in this round: round 4 follows and reads this round's diff.
