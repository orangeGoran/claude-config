# Validation round 4 — 20261129-172837-conductor-chat-and-events

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES, 1 blocking (`-validation-claude-4.md`)
- Codex (`validate-plan`): ON — NEEDS REWORK (`-validation-codex-4.md`)
- Snapshot: `-pre-round-4.md`
- This is the last round (max 4).

## Step a — check of the round 3 edits

- Claude checked the round 3 edits against the code: no `await` between `chatStart()`/`applyModeModel()` and `chatSend()` in `chatMessage()`; `chatKill()` keeps the key, so a Stop reaches `done()` as the live chat; `chatRestart()` and the fresh kill delete the key before `kill()`; `chatContextRefresh()` reloads the chat state after its await; `ledgerTemplate()` has `## Notes`; `lockState()` gives `gone`/`stale`. OK.
- REGRESSION R4 (Claude B1): round 3 D5 and the test "New chat during a carried batch" said New chat or Fork ends a carried batch, but `chatRestart()` refuses a busy chat ("The agent is still working. Stop it or wait for the answer first."). Fixed: D5 says both are refused during the turn; the test now goes refused → Stop → New chat → owner message → delivery; step 7 clears the fresh fields after the busy refusal.

## Findings

| # | Raised by | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | Off and on between ticks does not cancel a carried batch; a delivery waiting on the context refresh can go on after "off" | VALID | `gen` in `conductor.json` (+1 at each change of `on`); the carrier holds `gen`; `conductorAck()` acts only for the current `gen`; step 12 reloads the settings after the await. Tests "Switch off and on during a carried batch", "… during the context refresh" |
| F2 | Codex B2, Claude N3 | `carry` and `fromConductor` come from the HTTP body, so a local POST can forge them | VALID | D7, steps 7 and 13: a fourth, server-only argument of `chatMessage()`; test "Forged delivery fields" |
| F3 | Codex B3, Claude N4 | `POST /api/conductor` on any dashboard writes `paused`/`fails` into the shared chat state; the `.tmp` path can collide | VALID | The route writes only `conductor.json` (`.tmp.<pid>`, last save wins); the owner dashboard resets `paused`/`fails` when it sees a new `gen` (step 11) |
| F4 | Codex B4, Claude N6 | `ledgerNote()` rewrites the whole ledger and can overwrite an editor save or another note; headings in fences | VALID | Append with `appendFileSync()` when `## Notes` is last (the template order); else `writeIfUnchanged()` with a size and mtime check, else 409; `noteEdit()` skips fenced lines. Unit tests for both helpers |
| F5 | Codex B5 | The `.claude/settings.json` rule must land in the same change as the command | PARTIALLY VALID | A headless run cannot write `.claude/` (skill rule "Owner-only files"). Step 23: the owner adds it on the PR branch before the merge, and the PR body names it as a merge condition, so it lands in the same PR |
| F6 | Claude N1, N2 | The Endpoint access row and Affected files disagree with D7/step 9 about where the refusal is | VALID | Both now say: all six POST routes, in the group branch of the routes |
| F7 | Claude N5 | Reload the chat state before saving `fails` on the `ok: false` path | VALID | Step 13 |
| N1 | Codex | Record the CLI version and the real notes result | VALID (as before) | Already in the Browser test and Harness constraints |
| N2 | Codex | The parent plan calls the CLI read-only, the child adds `dash note` | VALID | The parent plan entry 3a is updated outside this loop (a parent plan is context for the validators) |

Only Codex raised F1, F5, N1, N2; only Claude raised R4, F6, F7. Both raised F2–F4.

## Final edits check

Diff `-pre-round-4.md` → the plan, read hunk by hunk with the three checks.

- Problem: the first version of the 409 test needed a hook in a test `io` that the route does not use, so it could not run. Fix: the 409 logic is the pure `writeIfUnchanged()` and the place logic is `noteEdit()` in `conductor.mjs` (step 4), unit-tested; the route test keeps the append and the validation cases. Sections: Steps 4, 5, 10; Tests (unit and `POST /api/ledger/note`); Affected files.
- Problem: `gen` was not in the chat state contract or the `conductorSettings` unit test. Fix: Contracts (chat state and `conductor.json`), step 1, unit test.
- Problem: step 11 used `gp` before it defined it. Fix: step 11 defines `s`, `gp`, `key`, `ch` first.
- Checked: no `b.carry` or `b.fromConductor` is left; every `acceptEdits` mention is gone; step numbers did not change (Wiring names steps 21 and 23, Context names step 22).
- Unresolved: none.

## Owner decisions

- Round 1 F7 (the `Waits for` place of plan 3a): asked in the chat, no answer yet.

## Validation response

Applied: R4, F1–F4, F6, F7, N1; F5 partly (owner step on the PR branch); N2 in the parent plan after this loop.
