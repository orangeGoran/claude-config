# Validation round 1 — 20261206-153317-check-slots

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (3 blocking, 16 non-blocking) — `20261206-153317-check-slots-validation-claude-1.md`
- Codex (`validate-plan`): ON — NEEDS REWORK (4 blocking, 2 non-blocking, 4 edge cases) — `20261206-153317-check-slots-validation-codex-1.md`
- Regressions from the previous round: none (first round of this run).

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex B1 | Slot location and count are parent open decisions; the plan takes them | PARTIALLY VALID | The conductor's standing answer lets the lead chat take safe engineering choices and record them under "Decisions taken for the owner" (done). Valid part: step 14 wrote them into the parent as owner decisions. Now: a new parent list "Decisions taken by the lead chat (owner's standing answer)"; Context says they are not owner answers. |
| X2 | Codex B2 / Claude NB | `wx` create leaves an empty file that a racer deletes as stale; two waiters clear the same stale file | VALID | Slot file is complete at create (temp file + `linkSync`); only the holder of `reclaim.lock` (mkdir) deletes a stale file, after a re-read; stale reclaim lock rule; two concurrent tests. |
| X3 | Codex B3 / Claude NB | Signals stop only the direct child; a SIGKILL of the wrapper frees the slot while tests run | VALID | Child in its own process group (`detached`), group signals, wait until the group is empty before release (also after a normal exit); slot file holds `pgid`; stale needs the group gone (or 2 h); tests for a grandchild and a killed wrapper. |
| X4 | Codex B4 | `CHECK_SLOT_WORKERS` not set per shard | VALID | Set to the per-shard count; shard test checks it. |
| X5 | Claude B1 | No-shell split breaks globs, `~`, `VAR=value` that checkParams accepts | VALID | Run through `/bin/sh -c '<cmd> "$@"' sh …extra`; glob test; decision bullet. |
| X6 | Claude B2 | Self-test inherits `CHECK_SLOT_HELD` / `CI` from a slot or CI | VALID | Every case clears the slot env; the bootstrap test passes `CHECK_SLOT_HELD=1` and `CI=1` to prove it. |
| X7 | Claude B3 | Foreground filtered and fallback runs now wait for a slot (10-minute foreground limit) | VALID | Extra arguments → no slot; the skill texts that run an unfiltered row in the foreground get the background sentence (step 9, 6 files added to Affected files); test of the texts. |
| X8 | Claude NB | No heartbeat test; no test that release keeps a foreign file | VALID | Both tests added (`CHECK_SLOT_HEARTBEAT_MS`, `CHECK_SLOT_STALE_MS` test hooks). |
| X9 | Claude NB | `EPERM` must count as alive; heartbeat `ENOENT` | VALID | In step 2 and Contracts. |
| X10 | Claude NB | Self-recursion when the command calls `check-slot.mjs` | VALID | `checkParams()` and run-time error; tests. |
| X11 | Claude NB | `<file>` in `testE2e`; the new marks in other commands | VALID | `checkParams()` errors (listed as breaking for such a repo); run-time `commandProblem()`. |
| X12 | Claude NB | Signal handlers during the wait; removal; shards in CI/nested | VALID | Step 3 says both; test of SIGTERM during the wait. |
| X13 | Claude NB | Shard output in memory up to 1 GiB | VALID | Temp files per shard. |
| X14 | Claude NB / Codex edge | Mixed `CHECK_SLOTS` values | VALID | `running` counts every slot file of the pool; test. |
| X15 | Claude NB | Roadmap has no "Parallel runs" line unless #56 merged first | VALID | Step 14 adds the line when it is missing. |
| X16 | Claude NB | "Read at run time" differs from the parent's "baked in" recommendation | VALID | Decision bullet names the parent recommendation; parent records it as the plan's choice (X1). |
| X17 | Claude NB | "11 places" is wrong | VALID | Measured: 19 lines in 8 files (`grep -rn -c -E … skills/bootstrap-project/templates`). |
| X18 | Claude NB / Codex NB | The other project's wrapper is named (public repo); its path is not reachable | VALID | Not named any more; its behaviour is written out in Steps 2 and 3. |
| X19 | Claude NB | Step 13 "two core-script lists" | VALID | Now "the list". |
| X20 | Claude NB | A merge upgrade can keep the old raw rows | PARTIALLY VALID | Checklist line says a merge takes the template rows; Open point. No verify.mjs check (scope). |
| X21 | Claude NB | Parent plan edits are not committed | INVALID for the plan | The conductor pushes plan files; named in the report. |
| X22 | Codex NB | First-run check does not prove the runner obeys the worker count | VALID | Harness constraints and Open points say it is a manual check. |
| X23 | Codex edge | More shards than workers | VALID | Decision bullet: each shard gets 1 worker; total can be over the share. |

Findings only one validator raised: X5, X6, X7, X8–X13, X15–X17, X19, X20 (Claude); X4, X22, X23 (Codex). Both: X2, X3, X14, X18; X1/X16 overlap.

## Validation response

Accepted and applied: X1 (part), X2–X20, X22, X23. Rejected: X21 (not a plan defect). No owner question: every change is a safe engineering choice, recorded in the plan's "Decisions taken for the owner".
