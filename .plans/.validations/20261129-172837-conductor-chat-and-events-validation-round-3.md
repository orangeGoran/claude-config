# Validation round 3 — 20261129-172837-conductor-chat-and-events

- Claude (`plan-validator`): ON — NEEDS REWORK, 2 small blocking defects (`-validation-claude-3.md`)
- Codex (`validate-plan`): ON — NEEDS REWORK (`-validation-codex-3.md`)
- Snapshot: `-pre-round-3.md`

## Step a — check of the round 2 edits

- Claude confirmed the round 2 carrier design against `chat-relay.mjs` (the replay buffer is emptied at each `result`, so a reconnect replays no old `result`) and `chatAttach()` (a reattached `ch` carries nothing). R1 of round 2 is closed.
- REGRESSION R2 (Claude B1): round 2 step 6 set `ch.lastLineAt` for every stdout line, and step 12 awaits `chatContextRefresh()`, whose answer is a `control_response` line; so the idle recheck after the await always failed. Fixed: D12 and step 6 count no `control_response` line; new test "The context answer does not block".
- REGRESSION R3 (Claude B2): round 2 step 15 scheduled `conductorSoon()` after every `result`, also after a failed batch, which breaks D11. Fixed: step 14 returns `true` when it put a batch back, and step 15 skips `conductorSoon()` then; the test waits 10 s with a 15 s tick.
- Cross-references: no step was added or renumbered this round; steps 21 and 23 in Wiring still match.

## Findings

| # | Raised by | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | Queue before `events.jsonl` is not at least once from the watcher: `watchProject()` saves `watch.json` before `addEvents()` | PARTIALLY VALID | The gap is the event log's own documented rule ("Events are written at most once", docs "Waits for and the event watcher"), chosen so a crash never pulls or launches twice. D5 now says "at least once from the moment the event is in the queue" and names that rule. No new protocol: it would change the watcher's guarantee, which is out of this plan's scope. |
| F2 | Codex B2, N1 | A message sent during a turn may get a turn of its own (`chatOnLine()` comment), so "the first `result` after the send" can be the owner's | PARTIALLY VALID | The comment is real (server.mjs `chatOnLine()`: "may be answered in that turn or in a turn of its own"). A send is made only when idle, and `chatMessage()` sets `busy` at once, so an owner message cannot be in flight before the batch; a later owner message ends after the batch's `result` or with it. D12 now states this; new test "A queued message with its own turn" |
| F3 | Codex B3 | `chatMessage()` is async; `carrying` is set after it returns, leaving a window | VALID | D5 and step 7: `chatMessage()` sets `ch.carrying` on the line before `chatSend()`, with no `await` between; step 13 passes `carry` |
| F4 | Codex B4 | A second dashboard can call the other group chat mutation routes | VALID | D7 and step 9: all six POST chat routes refuse a group chat on a dashboard that does not own the conductors; the "Two dashboards" test checks all six and that `ask/conductor.json` is unchanged |
| F5 | Codex B5 (also round 1 F6, round 2 N2) | The `acceptEdits` boundary is not verified | VALID | D3/D4 redesigned: mode `default`, the one allow rule for `dash.mjs`, and notes through `dash note` → new `POST /api/ledger/note` (Contracts, Endpoint access, Reference deviations, steps 1, 3, 10, 16, tests). The plan no longer depends on the behavior of a permission mode; the browser test records `claude --version` and that `dash note` runs with no card |
| F6 | Codex edge | Switch off and on during a carried batch | VALID | Step 11: "off" clears `carrying`; test "Switch off and on during a carried batch" |
| F7 | Codex edge | The intro can pass its size with many projects or a long path | VALID | D6 and step 3: at most 20 project names; unit test with 30 projects and a 200-character path |
| F8 | Codex edge | Fork, New chat or Stop during a carried batch | VALID | D5 names them; test "New chat during a carried batch"; Stop tests |
| C1 | Claude | A Stop followed by a good `result` does not pause; the stop flag is never cleared | VALID | Step 14: `good = ok && !stopped`; the flag is cleared at each ack; the second Stop case in the tests |
| C2 | Claude | A replaced chat object can still ack a newer batch | VALID | Step 14: act only when `chats.get(ch.key) === ch`; else only drop `carrying` (D5) |
| C3 | Claude | With no lock, `conductorAck()` returns before it clears `carrying` | VALID | Step 14 clears `carrying` first |
| C4 | Claude | A throw in `conductorAck()` inside a stdout or exit listener ends the server | VALID | Step 14: each call in `try`/`catch` |
| C5 | Claude | `chatRestart()` keeps the old `baseUsed` and `notes` | VALID | Step 7: `chatRestart()` clears them for a group chat; the New chat test checks `baseUsed: null` |
| C6 | Claude | A turn that never ends holds its batch until Stop; say it | VALID | D5 and the docs step |

Only Codex raised F1–F8; only Claude raised R2, R3 and C1–C6.

## Owner decisions

- Round 1 F7 (the `Waits for` place of plan 3a) is still open.

## Validation response

Applied: R2, R3, F2–F8, C1–C6; F1 partly (D5 names the event log's own rule). Round 4 checks these edits.
