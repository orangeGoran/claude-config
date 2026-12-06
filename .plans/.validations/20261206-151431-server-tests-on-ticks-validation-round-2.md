# Validation round 2: 20261206-151431-server-tests-on-ticks.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 edits: none. Claude checked `w.mergeRows()`, `restartMain(ready)`, "During a tick", the retry test, "Within a tick" and the pause revert check against `server.mjs` and found them correct. Step a self-check: the citations (`chatIdleNow()`, the two `paused` checks of `conductorDeliverOnce()`, `if (!putBack) conductorSoon(proj.group);` in `chatOnLine()`) were opened again; step numbers did not change.

## Findings

| ID | By | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | cd-exit races under `settle()`: a further tick can start claude again, so `starts().length === 1` can be skipped | VALID | `chatMessage()` returns after the spawn; the exit removes the chat, so the idle check of `conductorDeliverOnce()` does not hold the next tick | New step 3 rule "Counts and repeated attempts" (a) with the cd-exit rewrite |
| F2 | Codex (blocking) | `home-nostart` waits for `paused` that needs 3 delivery attempts; `until()` gets no ticks | VALID | `conductorDeliverOnce()` → `chatMessage()` throws before the send → `conductorFailed()` | Rule (b): `fails === 1` and `paused === true` use `settle(…, p)` |
| F3 | Claude | Name the other exact-count waits (`fails === i`, "batch back in the queue") and why they are safe | VALID | `chatIdleNow()` 3 quiet seconds after the failed result | Rule (c) |
| F4 | Claude | The cd-two "second server started no chat" check can no longer fail | VALID | the second server never ticks | Ask `tick(p2)` once, assert `ran: false` |
| F5 | Claude | Write out the order of step 4 | VALID | — | Step 4 lists the order |
| F6 | Claude | The retry revert check has a small margin | VALID | 5 s vs 3.5 s | Tests: run it on an idle machine |
| F7 | Codex | Plan 1 not merged; recheck its real code | RAISED BEFORE (round 1, F12) | no new evidence | none |
| F8 | Codex | `quiet()` does not prove a child finished | RAISED BEFORE (round 1, F13) | no new evidence | none |

Only Codex found F2; only Claude found F1 and F3–F6.

## Validation response

Applied F1–F6. F7, F8 raised before. No owner decisions. Round 2 = max rounds (2): no further round.

## Final edits check

`diff -u …-pre-round-2.md <plan>`: each hunk does what its finding asked. Problems found and fixed:

- Steps → step 3 "Which server": the stale name `home-slowtick` (renamed in round 1) → `home-retry`.
- Steps → step 3 "Which wait changes": it still sent every batch wait to `settle()`, against the new rule → added "unless the next rule ("Counts and repeated attempts") says otherwise".

Unresolved: none.
