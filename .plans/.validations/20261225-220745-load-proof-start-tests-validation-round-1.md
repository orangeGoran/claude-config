# Validation round 1 — 20261225-220745-load-proof-start-tests.md

- Claude: ON (`20261225-220745-load-proof-start-tests-validation-claude-1.md`)
- Codex: skipped (fast plan, one Claude round)

## Findings

| # | Raised by | Section | Finding | Verdict | What was done |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | Blocking | The changed `q-dead` test no longer proves the length of one minute, and no other gate test does | VALID | Step 4: rename the test, and add a test of the 60 s rule to `gate-live.test.mjs` |
| F2 | Claude | Should fix | Two short waits (5 s and 3.6 s) stay in files that the plan edits | VALID | Steps 4 and 5 remove the limits |
| F3 | Claude | Should fix | The second `w.running('a', 'r2')` has no purpose any more | VALID | Step 3 removes it |
| F4 | Claude | Should fix | The old restart test is needed in step 7, but step 5 changes it first | VALID | Step 5 does that check first |
| F5 | Claude | Should fix | The final diff check does not cover two edited test files | VALID | Step 7 reads the diff of the four files with temporary edits |
| F6 | Claude | Should fix | The 642.8 s is the time of a test part with several files, and the evidence for the launch record is missing | VALID | Context points 1 and 2 say what is proven and what is probable |
| F7 | Claude | Should fix | The run with the plain report has many 60 s waits | VALID | Step 7 stops it after the first failed test |
| F8 | Claude | Should fix | `call()` can hide an early request error as `aborted` | VALID | Step 6 |
| F9 | Claude | Edge case | A slow fake launcher can write `RUNNING` over the end report of the test, which then holds the slot for ever | VALID | Steps 2 to 4: the fake launcher writes the report before the arguments line that the tests wait for. This covers each user of the scripts, not only the three named tests |

## Regressions

First round of the run: no earlier edits to check.

## Final edits check

- Fix: the first line of step 7 ended with two different statements before its list. It now names the temporary edits first and the diff check after them.
- Unresolved problems: none.
- Lane check after the edits: `fast` (no change).

## Validation response — 20261225-220745-load-proof-start-tests.md

Accepted and fixed:
- F1: a test of the 60 s rule in `gate-live.test.mjs`, and a new name for the `q-dead` test (step 4)
- F2: the two short wait limits go (steps 4 and 5)
- F3: the second fake run of `r2` goes (step 3)
- F4: the check of the old restart test runs before its change (step 5)
- F5: the diff of the four files with temporary edits is read (step 7)
- F6: the wording of the causes (Context)
- F7: the long failing run stops early (step 7)
- F8: `aborted` only after the abort (step 6)
- F9: the fake launchers write the report first (steps 2 to 4)

Status: all findings resolved; the plan is ready.
