# Validation round 2 — 20261208-162824-fresh-session-every-step.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1: none. Claude checked every round 1 edit (the `; exit $?` wrapper, the guards, the narrowed suite cut, the result-file use, the env-var tests) across Goal, Decisions, Steps and Tests, and found them correct and complete.

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| C1 | Claude | after a suite cut, `--start-at` "run from that phase" re-runs Verify (verify mode) or fails at `git mv` (commit mode); the preflight sets `RUNNING`, so the status does not tell the finished phases | VALID (`skill-auto-pipeline` Step 0 preflight; Document item 4) | step 9 (e) names the entry point per mode; the `--start-at` bullet gets "the entry point of (e) wins"; Decisions; Tests (skill text) |
| C2 | Claude | `references/contracts.md` is shared with plan 2 | VALID (plan 2 Affected files) | Decisions: the shared doc file, separate hunks, `/merge-parent` on a conflict |
| C3 | Claude | lesson 35 exists | VALID (`lessons.md` lesson 35) | lesson 36 (Affected files, step 11) |
| C4 | Claude | two more existing tests break (`fresh_args()` extracted alone; the exact launch `rm -f` text) | VALID | step 6 (own `rm -f` line), step 10 |
| C5 | Claude | the suite between sessions loses `caffeinate` | VALID (`start_session()` `awake`) | step 4, Decisions |
| C6 | Claude | `record` errors go to stderr | VALID | step 4 `2>&1` |
| C7 | Claude / Codex | exit 126, 127, signals are not test failures | VALID | only exit 1 is a usable failed result (step 9, Decisions) |
| C8 | Claude | the rendered row has a note after the command | VALID | step 9 "the command of the row is …" |
| C9 | Claude | the rank of a `suite:` entry is not stated | VALID | step 3 |
| C10 | Claude | a finish-only session can count as "unattributed" in `run-usage.mjs` | VALID | Measurement compares totals |
| C11 | Claude | edge cases: resume after a verify-mode cut, Discard during the suite, base moves | VALID | Decisions "Edge cases" |
| X1 | Codex | the new paragraphs sit after the existing `suite-mark start` line | VALID (`## Unit-suite runs` Final run item 2) | step 9: both paragraphs before "Right before it, run:"; the `start` line only on the ordinary path |
| X2 | Codex | a failed result can be applied to a changed tree after a resume | PARTIALLY VALID: a resume by the owner gets no `--suite-result` (`fresh_args()`), and `suite-mark record` refuses a changed tree after a Flaky pass; a new commit was not checked | the `head:` rule (step 9, Decisions), the record guard stated, a test that a resume passes no `--suite-result` |
| X3 | Codex | the measurement omits the parent's `--top` rule | VALID (parent `## Measurement`, added after round 1) | Measurement step 2 uses `--top` and shows the tables side by side |

Only Claude found C1–C6 and C8–C11. Only Codex found X1–X3. Both found C7.

## Validation response

All 14 findings are valid (X2 partially) and applied. No finding needs an owner decision. The shared `contracts.md` file with plan 2 is a safe engineering choice (separate hunks), recorded under **Decisions taken for the owner**; the conductor should know that the parent's "shares no files" sentence is wrong for this one doc file.

## Final edits check

Round 2 is the last round (`--max-rounds 2`), so the round 2 edits were checked here (`diff -u …-pre-round-2.md <plan>`):

- Citations: the plan cites by section and symbol; the one line-free change (`usage()` range `2,36p` → `2,37p`) was checked in round 1. No `:line` citation was added.
- Cross-references: no step was added, removed or renumbered; every `step <n>` still points at the right step (step 3 rank rule, step 4 wrapper, step 6 rm line, step 9 paragraphs, step 10 tests, step 11 lessons).
- Propagation: the entry points of (e) are in step 9, Decisions and Tests; "exit exactly 1" is in step 9, Decisions and the Goal example (`suite result read: exit 1`); lesson 36 is in Affected files and step 11; the `awake` prefix is in step 4 and Decisions.
- Fixes made by this check: none needed.
- Unresolved problems: none.
