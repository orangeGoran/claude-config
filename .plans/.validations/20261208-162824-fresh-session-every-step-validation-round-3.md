# Validation round 3 — 20261208-162824-fresh-session-every-step.md

Run of 2026-12-08 after the owner's measurement note (`--max-rounds 1`; this is round 1 of that run).

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES, no blocking issue; every Before number checked against a fresh `run-usage.mjs --top 10` run)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK, 1 blocking)
- Regressions: none (first round of this run; the owner-note edits were made before the snapshot and both validators read them)

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| X1 | Codex | a failed suite result is used when `HEAD` matches, but in "stop at verify" and "full" modes the tree is uncommitted, so `HEAD` does not name the tree; a Flaky pass is treated as green before `record` | VALID (the existing Flaky rule in `## Unit-suite runs` calls a pass green, then records) | step 9 **Suite result**: the clean-tree rule next to the `head:` rule; a Flaky pass on a used result is green only when `record` exits 0, else the session runs "Test (full)"; Decisions; Tests (skill text) |
| X2 | Codex | the fake-claude tests cannot prove that a real session follows the cuts | VALID (non-blocking; already in **Harness constraints** and step 14) | none |
| C1 | Claude | the step rows do not add up to the total; the after-runs have more preflight rows | VALID | one sentence under the step table |
| C2 | Claude | run 1's ship session read `.plans/done/<slug>.md`, a separate group | VALID | a note under the top-5 table; "add both groups" in What to look for |
| C3 | Claude | Measurement item 4 came after the Before tables (a broken list) | VALID | item 4 moved after item 3 |

Only Codex found X1 and X2. Only Claude found C1–C3. Claude confirmed every Before number and found no private data.

## Validation response

All 5 findings are valid; X1 is applied, C1–C3 are applied, X2 needs no change (the plan already keeps the real-run check open). No owner decision is needed.

## Final edits check

`diff -u …-pre-round-3.md <plan>`:

- Citations: no `:line` citation added; the sections cited (Final run item 2, Flaky rule, `## Grouped`) exist.
- Cross-references: no step renumbered; Measurement items are 1–4 in order.
- Propagation: the clean-tree rule is in step 9, Decisions ("The session uses a suite result only for a failed run of the same clean tree") and Tests; the Goal example's failed-suite paragraph is a "to PR" run (clean tree), so it stays correct.
- Fixes made by this check: none needed. Unresolved problems: none.
