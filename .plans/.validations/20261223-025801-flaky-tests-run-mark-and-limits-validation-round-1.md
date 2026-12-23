# Validation round 1

**Target:** `.plans/20261223-025801-flaky-tests-run-mark-and-limits.md`
**Validators:** Claude ON (APPROVE WITH CHANGES, 0 blocking). Codex skipped (fast plan).
**Regressions:** 0. **Raised before:** 0.

| F# | Raised by | Severity | Verdict | Action taken |
| --- | --- | --- | --- | --- |
| F1 | Claude | Should fix | VALID: `test/bootstrap-project-helpers.mjs` builds its mark from a constant, which the search does not find | The limit of the guard test is in Decisions, steps 9 and 10, and Tests |
| F2 | Claude | Should fix | VALID: `apps/dashboard/AGENTS.md` says to run the server test files one at a time | Step 11 runs the calls one after the other |
| F3 | Claude | Should fix | VALID: both plans name the shared files in Affected files | Context names both plans; step 2 searches again for the old slug |
| F4 | Claude | Edge case | VALID: the launcher's resume guard uses `pgrep -f` | The short window that stays is in Decisions |
| F5 | Claude | Minor | VALID: the base moved to `b64f981b` | Context names it |
| F6 | Claude | Minor | VALID, harmless: the resume guard test has the process id twice in its slug | None |

## Validation response

```
## Validation response — 20261223-025801-flaky-tests-run-mark-and-limits

Accepted and fixed:
- F1: the plan says what the guard test does not find (Decisions, steps 9 and 10, Tests)
- F2: step 11 runs the test calls one after the other
- F3: Context names the two other sprint plans; step 2 searches again for the old slug
- F4: Decisions names the short window that stays in the launcher tests
- F5: Context names the new base commit

No change needed:
- F6: the process id twice in one slug is harmless

Status: no blocking findings; the plan is ready
```

## Final edits check

Each hunk was read against its finding. No step was renumbered.

- Problem: the F2 edit of step 11 said that one call runs its files one by one. `needOf()` in `.claude/scripts/check-slot.mjs` gives a `one` call with two files two cores, so they can run together. Fix (step 11 and How to verify): each server test file has its own call. No validator read this fix.
- Change after the round: Context now says that the collision was reproduced (the test run ended after the validation). No step changed. No validator read this edit.
- Unresolved problems: none.
