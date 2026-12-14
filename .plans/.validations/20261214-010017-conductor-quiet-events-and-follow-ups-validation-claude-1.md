**Validation round:** 1

## Plan validation: 20261214-010017-conductor-quiet-events-and-follow-ups.md

**Verdict:** APPROVE WITH CHANGES

TLDR: Most of what the plan says matches the code. Paths, symbols, line counts and the wiring are correct. One step has a real logic gap: as written, the held in-between reply is never delivered late, because `leadFlushOne()` skips any slot whose pending list is empty. Two smaller items also need fixes: the `wc -l` verify command has no allow rule, and the browser-test note about the sibling views is wrong. With those fixed, the plan can be built.

### Blocking issues

- [Edge cases / logic] Step 4 puts the held-reply check "after the `pending` move of a slot", but the slot loop in `leadFlushOne()` runs `continue` when the pending list is empty — `apps/dashboard/features/conductor/routes.mjs:280-281` (`if (!Array.isArray(list) || !list.length) continue;`) — The in-between `lead-reply` event leaves `pending` at the first flush (chat-session.mjs:306 calls `leadFlushOne(proj)` right after the save). On every later tick, when the chat goes idle, `pending` is empty, so the loop never reaches the held-reply check. D3's late delivery then never happens, and the conductor waits forever for a reply: the stall that D3 is there to stop. Fix: in Step 4, run the `heldReply` check for each slot on its own, before or apart from the `pending` guard (for example: read the chat file once, handle `pending` when it has items, then always check `heldReply`). Add an e2e assertion where the late delivery happens on a tick with an empty `pending` list (the second test in "End-to-end tests" covers this only if the check sits outside the guard).
- [Commands / allow rules] `wc -l apps/dashboard/features/sprints/routes.mjs` in "How to verify" (plan line 187) has no allow rule. `.claude/settings.json:4-54` has `Bash(grep *)` and `Bash(ls *)` but no `Bash(wc*)`. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:81`) and the fixed rules of `write_run_settings()` (`auto-pipeline.sh:455-466`) have none either. A headless run can stop as BLOCKED at this command. Claude Code's built-in read-only list may allow `wc` with no rule, but this review cannot check that, so treat it as missing. Fix: use `grep -c "" apps/dashboard/features/sprints/routes.mjs` (it counts lines; `Bash(grep *)` allows it), and change "(`wc -l`)" in D11 and Step 7 to match.

### Non-blocking concerns

- [Discrepancy / Browser test] The Browser test says the ended-sprint history "does not call `sprintDetailHtml()`". It does: `features/sprints/sprints.js:640`. The warning-card fold of an ended or missing sprint calls it too: `sprints.js:533`. The peek does not call it: `features/checklist/peek.js` has no call (grep finds `sprintDetailHtml` only in sprints.js and test/dashboard-page-helpers.mjs:29). `peek = true` only makes the plan links open the peek. With Step 9 as written, the Follow-ups list shows in the history folds and the warning folds, not in the peek. Suggestion: decide whether ended sprints show their follow-ups (useful for history, so keep it), state that in Step 9, fix the sibling list in the Browser test, and add a page-test assertion for the history fold.
- [Discrepancy] Step 9 says "take the gap and font size of `.ck-sprint-status`". That rule has neither: `features/sprints/sprints.css:25` is `{ font-weight:600; margin:6px 0 0; }`. Name a real source (for example `.ck-other-h` or `.ck-hline`), or give the values.
- [Reference implementation] The closer pattern for a store module with a `dir` callback is `poReviewSync(ctx, { dir })` in `features/sprints/po-review-sync.mjs:56` (temp file and rename at :81-84, `load` returned at :236), wired at `features/sprints/routes.mjs:258`, and also `sprintIssueSync` at routes.mjs:260. `followUpStore({ loadJson, dir })` already mirrors this shape. Name it in "Reference implementation", so the implementer copies the `.tmp.<pid>` naming and the returned `load`.
- [Wrong data in the sprint view] The origin of a lead reply is `planReq.tickets`, and `originRefs()` keeps a bare `#202` bare. `leadPlanRequest()` gives `{ repo: null, number }` for `#202` (`core/groups.mjs:249-250`). `sprintFollowUps()` then matches a bare origin to every sprint ticket with that number, in any repo of the group. The record's `project` is the project of the new ticket, not of the origin (Step 6 `followUpRecords`), so the origin repo is lost. Example: lead-1 of `acme-api` plans `#202` (an acme-api issue), creates `example/acme-web#225`, and the follow-up shows under a sprint whose ticket is `#202 @acme-web`, which is another issue. Suggestion: resolve a bare origin ref to `owner/repo#n` when the event is made, with the repo of the origin project: the lead's `proj.project`, or the run's `proj`, through `groupRepos()` or `ticketKey(t, issuesUrl, project)` (`core/groups.mjs:57`). Then the match rule works on full keys.
- [Race / duplicate late delivery] `chatIdleNow()` (`conductor/routes.mjs:31`) is true 3 s after the last stream line when `busy` is false and `bg` is empty. `ch.busy` turns on only at the first `assistant` or `message_start` line (`chat-session.mjs:225-228`), not at `system init`. When claude starts its follow-up turn after the `task_notification` and the first token takes more than 3 s, a tick can deliver the held reply as `late` while the final turn runs. The conductor then gets the in-between text as a final reply, and the real final reply after it. Suggestion: deliver late only after a longer quiet time (for example 30 s), or only when no `system init` came after the held reply (keep `turnsEnded` or the init time in the check).
- [Missing slot vs. a slot that is not attached yet] Step 4 delivers late when `chats.get(...)` is missing. Right after a dashboard restart, before the relay chats attach again, the map can be empty while the lead's background agents still run. Suggestion: treat "no chat object" as idle only after a quiet time, or only when the relay socket of the slot is gone.
- [Tests / affected files] The fake `claude` cannot write `task_started` or `task_notification` lines, and cannot start a turn by itself after a background task ends (`features/conductor/conductor-helpers.mjs:82-150`; only `hold-own` starts an own turn, 500 ms after a result). So the change to `conductor-helpers.mjs` is certain, not "if". Add it to Affected files now, and name the marker files (for example `bg-task`: write `task_started` with `is_backgrounded: true` before the result; `bg-done`: write `task_notification`, then start an own turn when `bg-follow` exists).
- [Tests / harness] The late-delivery e2e test needs 3 s of real idle time (`chatIdleNow`). `apps/dashboard/AGENTS.md` ("Watcher tests ask for ticks") says a check that needs real time sleeps that time and then asks for the tick. The Harness constraints say only `settle()`. Say: wait more than 3 s after the last fake line, then `POST /api/test/tick`, then `until()` for the queue line.
- [Breaking changes / consumers] `features/watcher/routes-watcher-notify.test.mjs:15-19` checks that `WATCHER_NOTIFY_NEEDS` names every `ctx.` read. It stays green when `sprintsNow` is added to both, but it is a consumer the plan does not name. It is also the natural place for a unit test of the new `addEvents()` branch: a record call for an event with `tickets` and a group, no call without a group, and a throwing `recordFollowUps` that only logs while the event still goes to `events.jsonl`. Add that test and the file to Affected files and "How to verify".
- [Conductor input] D8 says the conductor decides "broken" from the ticket text in the lead reply or the run report. For a `run-outcome` ticket, the conductor cannot read the run report: no dash command prints it (`dash plan` prints the plan; `dash ledger` prints only `tickets created: <ref>`, `conductor.mjs:273-276`), and the conductor acts only with dash commands. Suggestion: say in the intro that a run ticket with no text is listed as `not planned` with `<what>` = `see the ticket`, or add the issue title to the record.
- [Late reply line] A `late: true` lead-reply gets the same `eventLine()` text as a final reply. Consider adding ` (late: the background work ended with no final reply)` so the conductor knows that the text is an in-between report.
- [Final reply clears heldReply] Step 3 says "else leave `heldReply` out". The save at `chat-session.mjs:302` spreads `...a`, so an old `heldReply` stays unless it is removed on purpose. Write it as "build the object with no `heldReply` key (remove it from `a`)".
- [Estimates] D10 says "about 14 files" with no count. Affected files lists 16, plus `conductor-helpers.mjs` and `routes-watcher-notify.test.mjs`. Update the number or drop it.
- [Not verified] The claim that claude starts a new turn by itself when a background task ends (Context, plan line 23) cannot be checked from the repo. The owner's issue #241 quotes in-between replies ("Round 1 is running …"), which supports it. D3 covers the case where it does not happen.

### Edge cases the plan should address

- Held reply with an empty `pending` list at idle time — the normal case; see the first blocking item.
- Late delivery while the follow-up turn is starting (init line seen, no assistant line yet, more than 3 s) — a duplicate and misleading final reply for the conductor.
- Dashboard restart while a lead has background agents: `ch.bg` starts empty after reattach, so the next `result` counts as final (acceptable), and a missing chat object can trigger an early late delivery.
- Background shells that `bgTrack()` does not see: `chatIdle()` also checks `shellsRunning()` (`chat-session.mjs:63`), `chatIdleNow()` does not — a late delivery can fire while a shell still runs.
- The same follow-up ref from a lead reply and from a run (first record wins) — say that this is intended.
- Bare origin refs in a group with several repos — see the "wrong data" item.
- `follow-ups.json` cap: when an old record drops out at 200, its sprint card loses the line — say that this is intended.
- `sprintsState(..., { liveOnly: true })` (the /api/state Chats side view) now also reads `follow-ups.json` on each state build; consider skipping `followUps` when `liveOnly` is true.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (except the sibling note of the Browser test and the `.ck-sprint-status` style source)
- [ ] Reference implementation mirrored, deviations justified (the closer `po-review-sync.mjs` pattern is not named)
- [ ] Breaking changes for changed symbols listed (consumer search done; `routes-watcher-notify.test.mjs` is not listed)
- [x] Wiring & registration matches the code (`sprintsNow` is in the server CTX, server.mjs:525; `features.sprints` is the sprintsRoutes result; `conductorNow().groupTickets` is reached by chat-session.mjs:305 and watcher.mjs:159)
- [x] Scope stays inside the goal; no open decision is taken silently (the roadmap has no open decision at repo level; the conductor parent plan has no open item for this)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `GET /api/ledger` gets a new field only)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (the named sections exist: docs/plans-dashboard.md:729, 737, 830, 840, 841, 842, 913)
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`wc -l` has no rule; the check-slot rows and `grep -c` are allowed by `Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)`; no deny rule matches)

```
Update the plan at .plans/20261214-010017-conductor-quiet-events-and-follow-ups.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 4, move the heldReply check out of the pending-move part of leadFlushOne(): today the slot loop runs `continue` when `pending` is empty, so a check placed "after the pending move" never runs at idle time and the held reply is never delivered. Check heldReply for each slot on its own, also when the pending list is empty, and make the late-delivery e2e test cover a tick with an empty pending list. (evidence: apps/dashboard/features/conductor/routes.mjs:280-281)
2. Replace `wc -l apps/dashboard/features/sprints/routes.mjs` in How to verify with `grep -c "" apps/dashboard/features/sprints/routes.mjs` (no allow rule matches `wc`; `Bash(grep *)` does), and change "(`wc -l`)" in D11 and Step 7 to match. (evidence: .claude/settings.json:4-54, .claude/scripts/auto-pipeline.sh:81 and 455-466)

SHOULD FIX:
1. Fix the Browser test siblings: sprintHistoryHtml() and the warning-card fold call sprintDetailHtml(), and the peek does not. State in Step 9 that ended sprints show their follow-ups, and add a page-test assertion for the history fold. (evidence: apps/dashboard/features/sprints/sprints.js:533, :640)
2. In Step 9, name a real style source for the Follow-ups list: .ck-sprint-status has no gap or font size. (evidence: apps/dashboard/features/sprints/sprints.css:25)
3. Name po-review-sync.mjs (poReviewSync(ctx, { dir }), the .tmp.<pid> write, the returned load) as the reference for followUpStore. (evidence: apps/dashboard/features/sprints/po-review-sync.mjs:56, :81-84, :236; routes.mjs:258)
4. Resolve a bare origin ref (#202) to owner/repo#n when the event is made, with the repo of the origin project (the lead's proj.project or the run's proj, through groupRepos() or ticketKey()), so sprintFollowUps() does not match an issue with the same number in another repo. (evidence: apps/dashboard/core/groups.mjs:57, :249-250)
5. Make the late delivery safe against a follow-up turn that has started but has no assistant line yet: use a longer quiet time (for example 30 s), or skip when a system init line came after the held reply. Also treat a missing chat object after a restart with the same quiet time. (evidence: apps/dashboard/features/conductor/routes.mjs:31; apps/dashboard/features/chat/chat-session.mjs:225-228)
6. Add apps/dashboard/features/conductor/conductor-helpers.mjs to Affected files now, and name the fake-claude marker files that write task_started (is_backgrounded true) before the result, task_notification later, and an own turn after it. (evidence: apps/dashboard/features/conductor/conductor-helpers.mjs:82-150)
7. In Harness constraints, say that the late-delivery test waits more than 3 s of real time after the last fake line, then asks for one tick and waits with until(). (evidence: apps/dashboard/AGENTS.md "Watcher tests ask for ticks"; conductor/routes.mjs:31)
8. Add a unit test of the new addEvents() branch to apps/dashboard/features/watcher/routes-watcher-notify.test.mjs (a record for an event with tickets and a group, none with no group, a throwing recordFollowUps only logs), and add the file to Affected files, Breaking changes and How to verify. (evidence: apps/dashboard/features/watcher/routes-watcher-notify.test.mjs:15-19, :52-59)
9. In the introText follow-up rule, say what the conductor does for a run ticket whose text it cannot read (no dash command prints the run report): list it as not planned with "see the ticket". (evidence: apps/dashboard/features/conductor/conductor.mjs:273-276, :404)
10. In Step 3, say that the final reply's saveChat() builds the object with no heldReply key (remove it from `a`); a plain `...a` keeps it. (evidence: apps/dashboard/features/chat/chat-session.mjs:302)
11. Update the "about 14 files" count of D10 to the real number of Affected files (16 now, more with items 6 and 8).

ADD THESE EDGE CASES:
- A late eventLine() text that says the reply is late (the background work ended with no final reply).
- A background shell that bgTrack() does not see: chatIdleNow() does not check shellsRunning(), so a late delivery can fire while a shell runs.
- The same follow-up ref from a lead reply and from a run: the first record wins (say that this is intended).
- A record that drops out at the 200 cap leaves the sprint card (say that this is intended).
- sprintsState() with liveOnly (the /api/state Chats side view): skip the follow-ups.json read there, or say why not.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
