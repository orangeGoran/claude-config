**Validation round:** 2

## Plan validation: 20261214-010017-conductor-quiet-events-and-follow-ups.md

**Verdict:** APPROVE WITH CHANGES

The round 1 blocking findings are fixed in the plan text:
- F1: Step 4 now runs the held part for every slot. The `continue` it removes is at `features/conductor/routes.mjs:281`.
- F2: `wc -l` is now `grep -c ""`. `Bash(grep *)` is at `.claude/settings.json:25`.
- F3: no store file now. The follow-ups are read from `events.jsonl`.
- F4: the origin project rule is in D6 and Step 6.

I found no new blocking issue. The concerns below would make the build smoother and close a gap in D3.

### Blocking issues

None.

### Non-blocking concerns

- [Edge cases / D3 contradiction] A held reply is never delivered while `ch.bg` keeps a stale id. D3 says "a background task that ends with no new turn (killed, lost) must never leave the conductor waiting". But the late path needs `!leadWorking(ch)`, and `leadWorking` is true while `ch.bg.size > 0` (`features/conductor/routes.mjs:302`). `bgTrack()` removes an id only on `task_notification` or a new `background_tasks_changed` list (`features/chat/routes.mjs:164-166`). So a task that is lost with no notification keeps the slot "working", and the held final reply waits forever. A second case: a long background shell that the lead started makes every final reply an in-between reply. — Suggestion: add an upper limit. For example, a held reply older than a cap (`DASH_LEAD_HOLD_MAX_MS` through `envMs()`, default 15 to 30 min) is delivered with `late: true` even while `ch.bg` is not empty. Or narrow the D3 claim and say that this case is not covered.
- [Tests / harness] The e2e test does not say how the shared server gets `DASH_LEAD_LATE_MS: '1500'`. The tests in `conductor-lead-chats.test.mjs` use the shared server that `conductor-helpers.mjs:270` starts with `envFor(home, port)`, and `restartMain()` (`conductor-helpers.mjs:268-273`) takes no extra env. Without the value, the late test waits 30 s or more, or times out. — Suggestion: name the way in Step 9 or 10. Either add `DASH_LEAD_LATE_MS: '1500'` to the `envFor()` defaults (`conductor-helpers.mjs:201-210`; no other test writes `heldReply`), or let the test stop the main server and start it again with `envFor(home, port, { DASH_LEAD_LATE_MS: '1500' })`.
- [Tests for logic changes] No test covers D2. D2 says a failed reply (`ok` false) and a reply that names a changed parent plan still go to the conductor while background tasks run. The `between` rule sits inline in `chat-session.mjs` (the result branch, lines 292-309), so only the e2e tests reach it, and they cover only the tickets case. — Suggestion: put the rule in one pure export of `conductor.mjs`, for example `leadBetween({ ok, bg, tickets, parents })`, and unit-test four cases: ok with bg, failed with bg, parents with bg, no bg.
- [Step 10 clarity] The fake claude polls its marker files only inside a turn: `turn.timer` in `turnLines()` (`conductor-helpers.mjs:148-149`). Between turns nothing polls, so `bg-done` "a poll (as waiting() uses)" needs a new process-level `setInterval`. — Suggestion: say "a new process-level interval of 100 ms (not the turn timer)".
- [D6 matching] A bare origin `#202` from a plan of project acme-api matches a sprint ticket `example/acme-web#202`. The rule is "same repo when both name one", and only a sprint ticket with no repo checks `@project`. This mirrors `plansSprintTicket()` (`features/sprints/sprints.mjs:505-507`), so it is consistent. A tighter way: resolve a bare origin ref to the origin project's repo when the event is made, as `ticketKey()` does (`core/groups.mjs:57-63`). — Suggestion: resolve the ref, or name the looseness as intended in D6. Also consider reusing `plansSprintTicket()`, not a second copy of the rule.
- [Performance] Each append to `events.jsonl` changes its size, so `followUpReader` parses the whole file again (up to 5000 lines per project) at the next `GET /api/ledger`. `sprintTimes()` first skips lines that do not have the event type text (`features/sprints/routes.mjs:246`). — Suggestion: skip lines with no `"tickets"` text before `JSON.parse`, as `sprintTimes()` does.
- [Wiring] `envMs` is not imported in `features/conductor/routes.mjs` today (imports at lines 1-9). The plan's "check first" can say "add it".

Checked and correct:
- `conductorSkips()` at `conductor.mjs:249-251`; `madeText()` at 121-125; the `lead-reply` case of `eventLine()` at 163-170.
- The intro sentence at line 405 and the lead intro sentence at line 450. `TICKETS_MAX` at 462.
- `groupTickets()` at `routes.mjs:210-217`, which has exactly two consumers (`chat-session.mjs:305`, `watcher.mjs:159`). `leadFlushOne()` at 269-289; `leadWorking` is a `const` at 302 and is read only at call time.
- `addEvents()` at `watcher-notify.mjs:90-113`, where the event's own `at` wins over the write time. `outcomeEvents()` gives `previous: null` (`core/watch.mjs:91`).
- `listPlans()` rows have `tickets` and `sprint` (`routes/project-runs.mjs:208, 273`). `leadPlanRequest()` gives `planReq.tickets` (`core/groups.mjs:245-251`).
- `sprintsState()` at `features/sprints/routes.mjs:276-309`, which has no `statSync` import yet (line 12). The file has 776 lines (measured with `grep -c ""`).
- `sprintDetailHtml()` is called by the active card, the warning fold (line 533) and the history fold (line 640). The peek does not call it (only `sprints.js` and `test/dashboard-page-helpers.mjs` do).
- `.ck-other`, `.ck-other-h` and `var(--line)` are in `sprints.css:125-128`.
- `bgTrack()` has its test in `features/chat/routes-chat.test.mjs`. `grep -rln "ticket opened: D1"` finds no watcher fixture.
- The `conductorSkips` test line 432 (`previous: null` gives false) is the one test that the plan names to change. No other test asserts the old lead-intro sentence.
- Lead chats are never parked (`features/chat/routes.mjs:42-43`), so `chats.get()` is the right lookup.

### Edge cases the plan should address

- A background id that never gets a `task_notification` (lost task, killed child that the relay does not report). The held final reply then waits forever (see the first concern).
- The dashboard restarts while a real background agent still runs. After the chat attaches again, `ch.bg` can be empty, and the late reply comes after 30 s of quiet time while the agent still works. D3 accepts one more conductor turn for this. A test or a doc line that names it would help.
- An in-between reply sets `lastReply`, so the slot counts as "unread reply" for `dash send --new` until the final reply replaces it. That is acceptable, but `docs/plans-dashboard.md` "Lead chats" could say it.
- A failed in-between turn (`ok` false with bg): it is delivered at once (D2). Add a test (see the D2 concern).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `followUps` is a new field of `GET /api/ledger`, covered by the `sprintsState()` test)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the D2 cases have no test)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38` and in `RUN_EXTRA_ALLOW`; `Bash(grep *)` at line 25; the Browser test server has `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW` of `.claude/scripts/auto-pipeline.sh:81`; no deny rule matches)

```
Update the plan at .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Close the gap in D3: a held reply waits forever while ch.bg keeps an id that never gets a task_notification, because the late path needs !leadWorking(ch). Add an upper limit (for example DASH_LEAD_HOLD_MAX_MS through envMs(), default 15 to 30 min): past it, deliver the held reply with late: true even while ch.bg is not empty. Or narrow the D3 sentence "must never leave the conductor waiting". Add the env value to Contracts and the docs Environment step when you add it. (evidence: apps/dashboard/features/conductor/routes.mjs:302, apps/dashboard/features/chat/routes.mjs:164-166)
2. Say how the e2e server gets DASH_LEAD_LATE_MS=1500: add it to the envFor() defaults in conductor-helpers.mjs, or stop and start the main server with envFor(home, port, { DASH_LEAD_LATE_MS: '1500' }). Today the shared server and restartMain() take no extra env. (evidence: apps/dashboard/features/conductor/conductor-helpers.mjs:201-210, 268-273)
3. Move the between rule into one pure export of conductor.mjs (for example leadBetween({ ok, bg, tickets, parents })), call it from chat-session.mjs, and unit-test it in conductor-pure-conductor.test.mjs: ok with bg gives true; ok false with bg, parents with bg and tickets with bg give false; no bg gives false. (evidence: apps/dashboard/features/chat/chat-session.mjs:292-309)
4. In Step 10, say that bg-done is read by a new process-level setInterval (about 100 ms) of the fake claude, not by the turn timer: no timer runs between turns. (evidence: apps/dashboard/features/conductor/conductor-helpers.mjs:132-149)
5. In Step 6, let followUpReader skip lines with no "tickets" text before JSON.parse, as sprintTimes() skips lines by event type. (evidence: apps/dashboard/features/sprints/routes.mjs:246)
6. In D6 and Step 6, either resolve a bare origin ref to the origin project's repo when the event is made (as ticketKey() does), or say that a bare origin matches a sprint ticket with a repo by its number only, as plansSprintTicket() does. Consider calling plansSprintTicket() and not writing the rule a second time. (evidence: apps/dashboard/features/sprints/sprints.mjs:505-507, apps/dashboard/core/groups.mjs:57-63)
7. In the Wiring table, the envMs row: routes.mjs does not import envMs today. Write "add the import". (evidence: apps/dashboard/features/conductor/routes.mjs:1-9)

ADD THESE EDGE CASES:
- A background id that never gets a task_notification keeps the slot working, and the held reply never leaves (SHOULD FIX 1).
- After a dashboard restart, ch.bg can be empty while a real background agent still runs, so a late reply comes after the quiet time. Name it as one more conductor turn, accepted.
- An in-between reply sets lastReply, so the slot counts as "unread reply" until the final reply. Say it in the docs Lead chats step.
- A failed in-between turn (ok false with bg) goes to the conductor at once (D2). Test it.

Do not change anything the validation did not flag.
```
