**Validation round:** 1

## Plan validation: 20261225-220749-conductor-off-on-keeps-events.md

**Verdict:** APPROVE WITH CHANGES

Both causes agree with the code, the fix is at the root, and no existing test that turns the switch off depends on an immediate delete, except the one that step 9 changes. There is no blocking issue. The open points are one gap in what the plan promises (events that arrive during the off) and some missing details.

### Blocking issues

None.

### Non-blocking concerns

- [Goal / docs] The title says that a short off and on "never loses its events", but events that arrive during the off are still not queued. `addEvents()` writes the queue only while `loadConductor(group).on` is true (origin/main `apps/dashboard/features/watcher/watcher-notify.mjs:101`), and nothing replays them. Example: the owner turns the switch off at 10:00:00 and on at 10:00:20, and a `lead-reply` comes at 10:00:10: the conductor never gets it. The plan names neither this limit nor a decision about it. — Say it in the Goal, in "Checked and not a loss" (or a new "Not changed" item), in the guide text of step 13 and in the changelog entry: the events that already wait are kept; an event that comes while the switch is off goes only to `events.jsonl`, as today. Queueing them too would change `addEvents()` and the check "no queue while off" at `conductor-conductor-restarts.test.mjs:75`; that is a separate choice.
- [Decision 1] The 60 seconds are measured at a check, not at the "on". The watcher checks each 60 s, so an off of up to about 2 minutes can keep the events (off at 0 s, a check at 59 s keeps them, on at 110 s, before the next check). An off of hours also keeps them when no check runs before the "on" (the dashboard was stopped). The reason of decision 1 ("must not get old events hours later") is then not fully true. — Accept it and say so in the decision and in the guide ("a longer off deletes them at the next check; when the switch is on again before that check, they are kept").
- [Test detail] Step 6 names only `allProjects`. In `fakeCtx()` every other context key throws `unexpected <key>` (`apps/dashboard/features/conductor/routes-conductor.test.mjs:19`), and `conductorRoutes()` destructures the context when it is called (`routes.mjs:23`). The new delivery tests also need stubs for `json` (the route), `chatContextRefresh`, `savedModeModel` and `chatMessage` (`routes.mjs:94`, `:135`, `:138`), and a fake chat with `busy`, `closing`, `waits`, `bg` and `lastLineAt` (`routes.mjs:41`), all set before `conductorRoutes(ctx)`. — Name them in step 6.
- [Stale fact] The header waits for PR #509. It merged on 2026-12-25 at 21:08 UTC, so the condition is true. The local `main` is 4 commits behind `origin/main`. The plan's claims were checked against both; they hold on `origin/main`. — No change is necessary; keep the line.
- [File size] `features/conductor/routes.mjs` has 854 lines, over the limit of about 800 in `apps/dashboard/AGENTS.md`. The change adds a few lines to an existing section. — Let the run report name the split as an open item.
- [Cause 2 wording] The fake ends an unheld turn in the same synchronous handler that writes the log line (`conductor-helpers.mjs:202-206`, `:172`, `:142`), so the race window is very short, not "at the end of the same turn, a moment later". It needs a preempted process, which fits a loaded machine. — State it so; the conclusion does not change.

### Edge cases the plan should address

- The turn of the carried batch ends well while the switch is off: its result acks nothing (`routes.mjs:185`), so the conductor gets a batch that it already handled a second time, owner messages included. This is allowed by D5 (at least once), but until now an off that a check saw dropped it. Say it in step 5 or in the guide.
- Stop, then a short off and on, while the turn still runs: `ch.carrying` and `ch.stoppedByOwner` now stay set. `conductorAck()` clears both before its `gen` check (`routes.mjs:181-185`), so the next batch does not pause. No test covers this path after step 9, because that test now uses a long off. Add one assertion to the short-off unit test: with `stoppedByOwner: true`, the ack of the old result gives no pause.
- A restart during the short off: `offAt` is in the file and the new process has no `carrying`, so the sending file goes back to the queue after the "on" (`routes.mjs:86-89`). This works; no change.

### What was checked with special care

- **Cause 1:** right. `conductorDeliverOnce()` deletes both files at once when off (`routes.mjs:73-81`), `POST /api/conductor` only writes the settings (`routes.mjs:823-831`), and the timer of `conductorSoon()` (3.5 s, `routes.mjs:211-217`) is later than the quiet time (3 s, `routes.mjs:41`). The test asks for no tick after the "on", so nothing can repair a loss. The proof run itself was not repeated (not verified), but the code gives the same result.
- **Cause 2:** right as far as reading can show. When batch 26 takes the marker, it goes back to the queue with no retry, the notes turn then works, and `notesFails` never becomes 1. Other explanations were looked for: a slow context answer needs the 20 s limit of `chatControl()` (`chat-session.mjs:26`), which does not fit 7.8 s and 10.6 s before the wait; a missed `notesFails === 1` needs a stop of about 7 s, because the value stays 1 until the fresh session starts. No lost delivery was found.
- **Callers while off:** `watchTick()` (`watcher.mjs:760`), `conductorSoon()` from the chat result, the sprints, the lead flush and `tell`. All go through `conductorDeliver()`. A delivery that already runs is guarded by the second read of `on` and `gen` (`routes.mjs:97-98`).
- **Second dashboard:** it can only save `conductor.json`; `offAt` is in that file, so the owner dashboard sees it.
- **Notes turn and fresh session:** a notes turn that is carried across an off and on is dropped by the `gen` check and done again.
- **Existing tests with an off:** `cd-two` has no queue before the off; `cd-slow` runs no check during the off; the lead chat, slot, settings, global chat and `cd-noqueue` tests turn it off only at their end. Only `cd-stopoff` depends on the delete, and step 9 handles it.
- **Would each new test fail without the fix:** the two end-to-end tests with a tick during the off and the short-off unit test fail each time without step 5; the route test fails without step 4. The long-off and old-file unit tests pass today: they guard against a fix that never deletes, and the plan says so for the first one. The notes test is a repair of the test, not a proof of a fix.
- **Step 12:** the other uses of `fail-next` and `limit-next` (`delivery-a:128`, `:148`; `delivery-b:138`, `:214`, `:244`) are written with no turn running. No change is needed there.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the events during the off need one sentence)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the existing tests of the route stay)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38`, `:53`; no deny rule matches)
- [x] Release note step present

```
Update the plan at .plans/20261225-220749-conductor-off-on-keeps-events.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Say in the Goal, in the Context, in step 13 and in step 14 that only events that already wait are kept: an event that comes while the switch is off goes only to events.jsonl, as today. (evidence: origin/main apps/dashboard/features/watcher/watcher-notify.mjs:101)
2. In the first decision and in the guide text of step 13, say that the limit is measured at a check: when the switch is on again before the next check, the events are kept, also after more than 60 seconds. (evidence: apps/dashboard/features/conductor/routes.mjs:73-81, apps/dashboard/features/watcher/watcher.mjs:760)
3. In step 6, name the other stubs of the delivery tests: json, chatContextRefresh, savedModeModel and chatMessage, set before conductorRoutes(ctx), and a fake chat with busy, closing, waits, bg and lastLineAt. (evidence: apps/dashboard/features/conductor/routes-conductor.test.mjs:19, apps/dashboard/features/conductor/routes.mjs:23, :41, :94, :135, :138)
4. Let the run report name the split of features/conductor/routes.mjs (854 lines) as an open item. (evidence: apps/dashboard/AGENTS.md, "A file stays under about 800 lines")
5. In Cause 2, say that the fake ends the turn in the same handler that writes the log line, so the window is very short and needs a loaded machine. (evidence: apps/dashboard/features/conductor/conductor-helpers.mjs:142, :172, :202-206)

ADD THESE EDGE CASES:
- The turn of the carried batch ends well while the switch is off: the batch goes out a second time after the on (at least once, D5). Say it in step 5.
- Stop, then a short off and on while the turn runs: the ack of the old result does not pause the next batch. Add this assertion to the short-off unit test.

Do not change anything the validation did not flag.
```
