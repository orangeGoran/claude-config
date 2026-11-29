# Validation round 2 — 20261129-172837-conductor-chat-and-events

- Claude (`plan-validator`): ON — NEEDS REWORK (`-validation-claude-2.md`)
- Codex (`validate-plan`): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Snapshot: `-pre-round-2.md`

## Step a — check of the round 1 edits

The round 1 rewrite is the diff `-pre-round-1.md` → `-pre-round-2.md`. Both validators read it as this round's input.

- REGRESSION R1 (found by both validators): the round 1 delivery state machine (steps 11–14: a saved `deliver.turn` compared with `ch.turnsEnded`, and `sentTurns`) breaks D5 and can stop delivery for good. Evidence: every `ch` starts at `turnsEnded: 0` (`chatAttach()`), the relay replays the last old `result` on reconnect (`chat-relay.mjs`), a queued owner message ends with the same `result` as the running turn (`dashboard.test.mjs` fake "slow" join; the page "Queue" button), and an uncarried `sending` file left `deliver` set. Fixed this round by replacing the design (F1–F3 below), not by a rollback: the round 1 snapshot had the at-most-once loss that round 1 fixed.
- Citations and cross-references: the steps were renumbered (22 → 23). Checked: Context names step 22 for the Shipyard line; Wiring names steps 21 and 23; Hard rules, Affected files and Tests name no step numbers. OK.

## Findings

| # | Raised by | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude B2 | The saved turn number is compared with a counter that restarts at 0 on reattach; the replayed `result` acks the wrong turn | VALID | D5: the carrier is `ch.carrying` in memory on the chat object that sent the batch; only its first `result` acks; a reattached or new chat object carries nothing, so step 11 puts a `sending` file back. Tests "Restart with a carried batch", "Restart with no relay" |
| F2 | Claude B1, Codex B1 | Delivery stops for good: an uncarried `sending` file is put back but `deliver` stays set (relay died, 5 s close path, "off") | VALID | No saved `deliver` any more; step 11 checks only `ch.carrying`; "off" removes the files; `done()` acks before its early return (step 14) |
| F3 | Claude B3, Codex B2 | `sentTurns` falls behind when the owner queues a message into a running turn (one `result` for both), so the chat never counts as idle | VALID | D12: idle = not busy, no waits, no background task, not closing, no `claude` line for 3 s (`ch.lastLineAt`); a delivery is tried 3.5 s after each group `result` (`conductorSoon()`). Test "Busy chat, and a message queued in the turn" |
| F4 | Claude B4, Codex B4 | After the `await chatContextRefresh()` the step sends or kills with no new idle check and saves an old copy of `a` | VALID | Step 12: after the await, read `ch` and `a` again and check idle; step 13: no `await` between that check and the send |
| F5 | Claude B5 | A failure resends at once with no limit: a start failure loops, Stop does not stop; the "ends at start" log line is never written | VALID | D11: a failure waits for the next tick; 3 failures in a row or Stop pause delivery until the owner sends a message or switches off and on; `conductorAck()` logs `delivery failed (<why>)`. Tests "A failed turn…", "Pause after 3 fails", "Stop pauses", "A claude that ends at start" |
| F6 | Claude B6 | "No watcher, no delivery" cannot fail: `conductorAck()` does nothing with no `deliver`, so `holdsLock()` is never reached | VALID | Step 15 schedules a delivery after every group `result`, so the owner's turn reaches `conductorDeliver()` and its `holdsLock()` check; the test waits 5 s |
| F7 | Claude B7, Codex B2 | `conductorAck()` has no lock check; a second dashboard can start a second conductor for one group | VALID | Step 14: `conductorAck()` returns unless `holdsLock()`; D7 and step 7: a dashboard that does not own the conductors (another live lock holder per `lockState()`) refuses a send to a group chat. Test "Two dashboards" |
| F8 | Codex B3 | The event and queue writes, and the queue-to-sending moves, have crash windows that lose events | VALID | D5: new copy first, old copy second (queue before `events.jsonl`; `sending` before the queue shrinks; queue front before `sending` is deleted); `moveLines()` with an injected `io` (step 4) and unit crash cases |
| F9 | Codex B5 | A first event that does not fit gives `sent: 0` and blocks the queue for good | VALID | D6 and step 3: the intro is under 2,000 characters, one line at most 1,200, and `batchText()` always takes the first line (cut to fit). Unit tests |
| N1 | Codex | The image route gives 404 for a missing image; the plan said 404 does not apply | VALID | Contracts and the "Routes" test: a missing image gives 404 |
| N2 | Codex | The real permission behavior is not verified | VALID (non-blocking, as round 1 F18) | The browser test writes the result of the real notes turn in the run report |
| N3 | Claude | Say where in the `result` branch `conductorAck()` goes | VALID | Step 14: after `ch.last` is set |
| N4 | Claude | The `chatReattach()` sort must drop `.json` and read base 36 | VALID | Step 8 |
| N5 | Claude | The fake markers "hold"/"fail" can appear in the intro or notes text | VALID | The fake reads marker files (`hold`, `fail-next`, `exit-at-start`), not words |
| N6 | Claude | `introText()` needs `--port` | VALID | Steps 3 and 7 |
| N7 | Claude | Two page sites still read `project` (the `chatMetaLoad()` check and `chatSendMsg()`) | VALID | Step 17: `chatMetaKey()` and the check `chatMetaKey(ch.p) !== chatMetaKey(p)`; the source-check test covers `chatMetas[` |
| N8 | Claude | `notes: 'done'` stays set after the context falls again | VALID | Step 12: `notes: null` when `needsFresh()` is false |
| N9 | Claude | A conductor that waits on a permission card gives no sign | PARTIALLY VALID | `conductor.asks` in `/api/ledger` and "asks you" in the box; no new notification (out of scope) |
| N10 | Claude | The `submodule-behind` line is not clear | VALID | Step 2: `pin <pin>, upstream tip <tip>` |

Only Codex raised F8, F9, N1, N2; only Claude raised F5, F6, N3–N10. Both raised F1–F4 and F7.

## Owner decisions

- Round 1 F7 (the `Waits for` place of plan 3a) is still open; asked in the chat after round 1.

## Validation response

Applied: F1–F9, N1–N8, N10; N9 partly. R1 fixed by the new design. Round 3 checks these edits.
