# Validation round 2: 20261219-121105-ab-leak-scan-quota-retry

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 edits: 1 — the round 1 fix for the quota test (`tries: 1` in runSession()) missed the second timer in runB() (`apps/ab-test/side-b.mjs`, `quotaTimer` interval), so the Context and Breaking changes claims were wrong. Fixed this round (C-B1/X-B2).

## Findings

| # | By | Section | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| C-B1 / X-B2 | both | Quota | runB() has its own quota timer; the ab-command test runs through runB(), not runSession() | VALID (checked `apps/ab-test/side-b.mjs:199-208`) | new Step 10 (`tries: 1` in runB() timer); side-b.mjs in Affected files, Overlap, Breaking changes, Context, Decisions, Tests |
| X-B1 | Codex | Leak rule | The existence check at scan time can clear a write-then-delete outside the stage | VALID | rule (b) now needs a fixed input file name (STAGE_INPUTS) instead of a missing name; new test `echo x > ../notes.txt; rm ../notes.txt` is a hit |
| X-B3 | Codex | judge2 keep | the kept judgment ignores today's control run | VALID | new controlIdOf(); `controlId` in `judge/v2/<V>.json`; keep needs the same controlId and a control with no unjudged file; tests |
| X-B4 / C-N3 | both | Tests | the clock test can fail against correct code | VALID | the fake fetchImpl sets the clock value before it answers |
| C-N1 | Claude | Step 3 | parent path compared in the given form, not the real form | VALID | Step 3 compares against pathForms() of the parent |
| C-N2 | Claude | Step 3 | collect the resolved path (after a `cd`); unknown folder is never cleared | VALID | Step 3 says both |
| C-N4 | Claude | Tests | keep test counts the wrong fake | VALID | counts `s.vbin.calls()` |
| C-N5 | Claude | Runbook | some lines cut at 200 characters, may not all clear | VALID (no change needed) | runbook already says a line that stays flagged is read by hand |
| C-N6 | Claude | Parent | parent item 10 says "over 35 s" | VALID | parent item 10 text fixed |
| X-N1 | Codex | Evidence | sandbox facts not verified | RAISED BEFORE (round 1, X-N4) | no change |

Found by one validator only: X-B1, X-B3 (Codex); C-N1, C-N2, C-N4 to C-N6 (Claude). Both: the runB() timer and the clock test.

## Validation response

Applied: C-B1/X-B2, X-B1, X-B3, X-B4/C-N3, C-N1, C-N2, C-N4, C-N6. No change: C-N5 (covered), X-N1 (raised before). Owner decisions: none.

## Final edits check

Read `diff -u` of pre-round-2 against the plan. Problems found and fixed:
- Breaking changes (quotaCheck consumers) still said "runSession() (its start check retries …), runB()" as if runB() had no timer: rewrote to "runSession() and runB() (their start checks retry; their checks during the run pass `tries: 1`)".
- Steps: inserting Step 10 (runB()) left two items numbered 11 and two numbered 13/14: renumbered to 11 judge2, 12 ab.mjs judge2 call, 13 docs, 14 AGENTS.md, 15 changelog; the reference "Steps 9 and 10" (session.mjs, side-b.mjs) points at the right steps.
- Tests (Codex review stage): a case `cd code; cat ../../change.patch` that I added had an unclear expected result under the rule; removed it.
- Docs step 13 still described the old "missing name" rule: rewritten to the input-name rule.
- Grep for `existsSync`, `does not exist there` and `missing name`: no stale text left.
Unresolved: none.
Lane: full (R1 size: 19 files, limit 4), still full.
