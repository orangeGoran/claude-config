# Validation round 3: 20261206-151536-handoff-default.md

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)
- Before this round, the lead chat aligned the plan with the skill-5-ship text of PR #66 (`origin/auto/20261205-220702-smart-re-runs`): the two `(a pilot run: …)` clauses of Step 3 "After a merge that brought commits", the `git merge-base --is-ancestor <m>^2 origin/<base>` search (finding F4) kept, and plan 2's test that asserts `<sha>..HEAD`. Claude confirmed every quote against that branch.

## Findings

| # | Raised by | Finding | Verdict | Evidence / action |
| --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | No liveness lock across the chain; a resume in the gap can overlap the next session | RAISED BEFORE (round 1, X3; round 2, X1) | No new evidence (same `server.mjs` `pipelineLive()` reference). Known limit under Decisions. No plan change |
| X2 | Codex (edge) | Stale lock after a launcher dies | RAISED BEFORE (follows X1) | No lock in scope. No plan change |
| C1 | Claude (blocking) | Step 10 uses `git rm`, which has no allow rule for a run | VALID | `.claude/settings.json` has no `git rm` rule and denies `Bash(rm -rf*)` (line 53); `write_run_settings()` allows `Bash(git add*)`. Step 10 now uses a bare `rm <path>` per file; the Commit phase stages each deletion with `git add <path>` |
| C2 | Claude (should fix) | `.claude/bootstrap.json` `stack.extraCommands` still has the Handoff pilot row (line 141); an upgrade renders it back into AGENTS.md | VALID | Owner item added under Affected files and step 15 (a run does not write under `.claude/`) |
| C3 | Claude (should fix) | `handoff_cuts()` missing from Wiring and Affected files | VALID | Added to both |
| C4 | Claude (should fix) | "about 30k context" is not measured | VALID | Example now says "a small context … (the numbers are an illustration)" |
| C5 | Claude (edge) | A resume with `AUTO_PIPELINE_FRESH_SESSIONS=0` passes no `--handoff` | VALID | Step 12 contracts.md bullet says so |

Found by one validator only: X1/X2 (Codex), C1–C5 (Claude).

## Regressions

None (round 1 of this run).

## Validation response

Accepted and applied: C1 (blocking), C2, C3, C4, C5. Raised before, no change: X1, X2. A next round runs because C1 was a blocking fix.
