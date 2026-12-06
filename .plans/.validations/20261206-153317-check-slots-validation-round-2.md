# Validation round 2 — 20261206-153317-check-slots

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (2 blocking, 16 non-blocking) — `20261206-153317-check-slots-validation-claude-2.md`
- Codex (`validate-plan`): ON — NEEDS REWORK (6 blocking, 2 non-blocking) — `20261206-153317-check-slots-validation-codex-2.md`

## Step a — check of the round-1 edits

Citations of the edited hunks re-opened: `skill-2-implement` Step 3 item 3 and Step 4 item 4, `skill-auto-pipeline` item 5.5 and the Phase 3 "Run every command" line, `skill-5-ship` Step 3 first paragraph, `skill-6-finish` item 8, `pr-feedback` item 5, `test-reviewer.md` command bullet: all exist. Regressions: 0. (Round-1 X7 was not complete; that is finding Y3, not a regression of an edit.)

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| Y1 | Codex B1 | Slot location and count are owner decisions | RAISED BEFORE (round 1, X1) | No new evidence. The conductor's standing answer covers safe engineering choices; the plan records them under "Decisions taken for the owner" and the parent gets a "taken by the lead chat" list. |
| Y2 | Codex B2 / Claude NB | Only one shard group is recorded; a killed wrapper frees the slot while another shard runs | VALID | Groups file `slot-<k>.groups`, one line per group, written by each child shell; stale needs every group gone; test "Killed wrapper with shards". |
| Y3 | Codex B3 | Wrapper death between spawn and the group record | VALID | The child shell writes `$$` before the command starts; a dead owner's slot gets a 30 s grace; `isStale` grace test. |
| Y4 | Codex B4 / Claude NB | Reclaim-lock break can take a fresh lock; `ENOENT` of the losing rename | PARTIALLY VALID | Token file in the lock; give back only with own token; `ENOENT` → skip; a moved fresh lock is put back (`restoreIfFresh`); deterministic tests. The remaining three-event race is written down as a residual risk in Decisions (worst case: one extra suite for one run). A kernel lock needs a dependency (hard rule). |
| Y5 | Codex B5 | Waits only for #55, uses #54 | INVALID | `.plans/20261206-151536-handoff-default.md` line 7: `- **Waits for**: claude-config plan 20261205-220702-smart-re-runs merged`. #55 merged ⇒ #54 merged. Context now says so. |
| Y6 | Codex B6 / Claude B1 | `skill-3-test` 2a item 1 "Test (full)" fallback and `test-review/SKILL.md` item 4 run in the foreground | VALID | Both get the background sentence (step 9); `test-review/SKILL.md` added to Affected files; skill-text test. 2c item 4 reruns 2a/2b the same way (no own text). |
| Y7 | Claude B2 | Heartbeat test cannot fail | VALID | Replaced: the slot file's time stays under 400 ms old during the run. The stale rule now also drops "live owner + old time → stale" (a live owner keeps its slot), so the heartbeat matters for the dead-owner grace and the 2-hour cap. |
| Y8 | Claude NB | Owner decision 1A (test-suite plan before check-slot plan) | VALID | Second `Waits for` line: tick-on-demand merged. |
| Y9 | Claude NB | Concurrent tests are probabilistic; wrappers must be own processes | VALID | Deterministic `reclaim()`, create and `isStale` cases added; the claim narrowed; own-process note. |
| Y10 | Claude NB | Clear every `CHECK_SLOT*` var | VALID | Step 4. |
| Y11 | Claude NB | `reclaim`/`tryAcquire` get no stale time; Wiring exports miss `commandProblem` | VALID | `staleMs` parameter; Wiring list updated. |
| Y12 | Claude NB / Codex NB | `test-cost.mjs` not on main | VALID | Reference is `upgrade-run.mjs` `runCheck()` (on main). |
| Y13 | Claude NB | `CI=false`/`0`; pool not writable; cwd outside git; `.tmp-*` leftovers; heartbeat on a foreign file; `SIGTTOU` | VALID | All defined in Contracts/steps; tests for `CI=false`, `CI=0`, pool not writable. Child stdin is `ignore`. |
| Y14 | Claude NB | Any extra flag skips the slot | PARTIALLY VALID | Documented as a decision: skills add arguments only for filters; `AGENTS.md` says "Test (full)" runs with no extra arguments. |
| Y15 | Claude NB | 2-hour background limit with the wait | VALID (already) | `skill-3-test` sentence says the wait counts toward the 2-hour limit. No change. |
| Y16 | Codex NB | Fair-share sum can be over the core count | VALID | Goal item 2 states the limit. Measuring is a manual Open point (step 16). |
| Y17 | (self) | `exec VAR=value cmd` fails in sh | VALID (found in the final edits check) | The child shell runs the command without `exec`. |

Findings only one validator raised: Y5, Y16 (Codex); Y7–Y15 (Claude). Both: Y2, Y4, Y6.

## Final edits check

Hunks of this round re-read. Checks: citations (`skill-3-test` "### 2a — Unit tests" item 1, `test-review/SKILL.md` item 4 "Run `command` exactly as given.", `upgrade-run.mjs` `runCheck()`, `watch.mjs` `parseWaitsFor()`: all exist); cross-references (no step was renumbered); propagation (no `setGroup` and no `pgid` field of the slot file are left: `grep -n -E "pgid|setGroup"` shows only group-id uses of `process.kill(-pgid, …)`).

Fixes made in this check (no validator has read them):
- Decisions — the child shell runs `<cmd>` without `exec` (a leading `VAR=value` word would fail with `exec`); Step 3 spawn line changed the same way (Y17).
- Decisions — the "/bin/sh -c" bullet points at the child-shell form.

Unresolved: none. Residual risk (written in the plan): the double break of a dead reclaim lock (Y4).

## Validation response

Accepted and applied: Y2, Y3, Y4 (part), Y6–Y14, Y16, Y17. Raised before: Y1. Rejected: Y5 (evidence above). No owner question.
