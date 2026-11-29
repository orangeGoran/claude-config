# Validation round 1 — 20261129-172837-conductor-chat-and-events

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (`validate-plan`): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Snapshot: `-pre-round-1.md`
- Regressions: none (first round of the run)
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude B2 | The conductor is a root chat only after the first delivery; an owner Send first fails; a session the owner starts gets no intro | VALID | `chatStart()` refuses a chat with no session unless `a.root` (server.mjs "This plan has no Claude session to continue yet.") | Step 7: `chatStart()` sets `root: true` for a group chat; `chatMessage()` adds the intro when there is no `a.current` (D9); test "Owner message first" |
| F2 | Codex B3, Claude B1 | `chatMessage()` answers `ok: true` before `claude` runs; a start failure shows later in `done()`; the emptied queue loses the events; the failed-send test cannot pass | VALID | `chatRelayStart()` returns at once; `chatAttach()` `done()` only sets `chatNotes` | D5 now "at least once": `conductor-sending.jsonl` holds the batch until the turn's `result`; `conductorAck()` (step 14) from the `result` branch and from `done()`; the restart and failed-turn tests |
| F3 | Codex B2 | The notes turn advances on `saving: true` without a good result; failure, restart, concurrent triggers can drop the old session before notes are saved | VALID | `chatOnLine()` `result` sets `ch.last.ok`; nothing in the old step 7 read it | Steps 12 and 14: `deliver: { kind: 'notes', turn }`, `notes: 'done'` only on a good `result`, 2 fails then fresh anyway with a log line; restart puts a carried batch back (step 11) |
| F4 | Codex B4 | 50 lines of several 200-char fields can pass the 20,000-char cut of `chatMessage()`, which then cuts the overflow line | VALID | `chatMessage()` `String(b.text).trim().slice(0, 20000)` | D6, step 3: `batchText()` keeps whole lines within `room` (18,000 minus the intro), the rest stays queued; boundary unit test |
| F5 | Codex B5 | Queue writes and "off" are not coordinated across dashboards with one HOME | PARTIALLY VALID | `addEvents()` already runs under `fence()` (watcher lock), so only one dashboard appends; the old step 6 let `POST /api/conductor` from any dashboard empty the queue | D7: only the lock holder writes the queue and `sending` files (`fence()`), the route writes only `conductor.json`; the deliverer drops the files when off; test "Off again, two dashboards". No new cross-process lock: the watcher lock is that lock. |
| F6 | Codex B6 | `acceptEdits` plus the owner's settings is not an enforced read-and-advise boundary; prompt text is not enforcement | PARTIALLY VALID | `chatStart()` runs with `--setting-sources user,project,local`, the same boundary as every dashboard chat | D3/D4 now state the real boundary (edits only in the group folder without a card; other commands outside the owner's allow lists wait for a card; `dash.mjs` cannot launch). No owner decision needed: the scope did not grow. |
| F7 | Codex B7 | The orchestrator parent puts phase 3 right after phase 5 in the `Waits for` chain; the plan has no `Waits for` line | OWNER DECISION | `.plans/20261123-100855-orchestrator-parent.md` phase 3 "Order"; the chain today: phase 5 (merged) → `20261127-230102` (PR #18) → `20261127-230103` → `20261127-230104` | Asked the owner (see below) |
| F8 | Codex B8 | Route tests miss 404 and do not cover each changed chat route | PARTIALLY VALID | The dashboard has no sign-in and answers a bad project with 400 `bad request` (server.mjs GET `/api/chat*`) | Tests "Routes": each of the 11 chat routes with a bad group and a bad slug, 403 on two POSTs, and why 401/404 do not apply |
| F9 | Claude B3 | The fresh-session test cannot trigger: `ch.context` is old when the check runs | VALID | `chatContextRefresh()` runs at open, turn end and during turns only | Step 12: `await chatContextRefresh(ch)` before the check; the test writes `ctx.txt` back after |
| F10 | Claude | `groupChatProj()` lacks `doneDir`; a plan-side selection throws in `planPathOf()` | VALID | `planPathOf()` joins `proj.doneDir`; `selectionTag()` calls it for `side === 'plan'` | Step 6 adds `doneDir`; D10 and steps 7/18 drop the selection for a group chat |
| F11 | Claude | The kill at the notes `result` can end a turn the owner queued; the busy check ignores `ch.bg` | VALID | `chatIdle()` checks `ch.bg.size`; queued messages run after a `result` | Step 6 `chatIdleNow()` (`bg`, `waits`, `closing`, `turnsEnded >= sentTurns`); step 7 counts `sentTurns` |
| F12 | Claude | `model: 'default'` in the batch undoes the owner's model pick | VALID | `applyModeModel()` applies `b.model`/`b.mode` to an open chat | D3, step 13: an open chat gets its own `mode`/`model`; test "Model and mode kept" |
| F13 | Claude | The D2 minimum of 20,000 can be below a new session's size and loop | VALID | no command measured a new session's size | D2: minimum 50,000 and the growth rule (`FRESH_GROWTH`, `baseUsed`), one log line; unit and end-to-end tests |
| F14 | Claude | A restart during the kill can leave two meta files for one key; `chatReattach()` may keep the old relay | VALID | `chatReattach()` keeps the first of `readdirSync()` per key | Step 8: read newest first; Breaking changes and Reference deviations list it |
| F15 | Claude | After the reset, `a.own` keeps the old session, so the panel shows it | VALID | `planSessions()` counts `a.own` for a root chat | Step 12 resets `own: []`; fresh-session test checks it |
| F16 | Claude | "No watcher, no delivery" cannot fail; "kill by PID" has no PID; `after()` reuse is not possible across files; the fake `claude` gives every start `ses-probe` | VALID | meta file has `sock`, no PID (`chatRelayStart()`); `dashboard.test.mjs` fake line `ses-probe` | Tests: the no-watcher case runs `conductorAck()` through an owner turn; relays end by `{"relay":"kill"}`; own `after()`; the fake gives each start its own id |
| F17 | Claude | Steps 7, 11, 12, 13 were far bigger than 2–5 minutes | PARTIALLY VALID | — | Split into 22 steps; the delivery is 4 steps (11–14) |
| F18 | Claude | Whether `acceptEdits` edits `ledger.md` under `~/.claude/` without a card is not verified | VALID (non-blocking) | cannot be shown with a fake `claude` | Harness constraints; the browser test runs a real notes turn |
| N1 | Codex | `/api/plan` answers 200 `(plan not found)`; the CLI must handle it | VALID | GET `/api/plan` in server.mjs | Step 16 and a `dash.mjs` test |
| N2 | Codex | How to verify lacks the changelog validator | VALID | `changelog.d/AGENTS.md` | Added `node .claude/scripts/changelog-validate.mjs --base origin/main`; step 21 `audience: internal` |
| N3 | Codex | The sibling plan paths may be stale | VALID (checked) | all four files are in `.plans/` today (`ls .plans`) | Breaking changes: the run checks them at its start |

Only Codex raised F4–F8 and N1–N3; only Claude raised F9–F18. Both raised F1 and F2.

## Owner decisions

- F7: the place of plan 3a in the `Waits for` chain. Asked in the chat after this round.

## Validation response

Applied: F1–F6, F8–F18, N1–N3 (F5, F6, F8, F17 partly, with the reasons above). Open: F7 (owner). The plan was rewritten in place; round 2 checks the edits.
