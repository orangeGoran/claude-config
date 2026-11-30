**Validation round:** 2

## Plan validation: 20261130-130001-conductor-lead-chats.md

**Verdict:** APPROVE WITH CHANGES

The round-1 edits mostly hold up against the code. These parts check out: `gitIn` gives `{ ok, out, err }` with `out` already trimmed (server.mjs:2171-2174). `ledgerState()` is async already, and `conductorState()` has one caller (server.mjs:1566), so making it async is safe. The step 6 await before `fence()` fits the existing pattern (`pipelineLive()` at server.mjs:2772). `chatRestart()` followed by `chatMessage()` gives a new session with the intro (server.mjs:4054-4068, 3943). D8's busy check cannot race, because `chatMessage()` has no await before `ch.busy = true` on the lead path. One blocking defect is left, in D10 (a replayed `result` line). There are also some smaller inconsistencies.

### Blocking issues

- [Edge case / wrong data] The `lead-reply` event repeats after every dashboard restart. D10 removes duplicates only for `lead-asks` (`lastAskId`), and not for the `result` line. — apps/dashboard/chat-relay.mjs:15-16 ("A new connection gets the lines of the turn running now again (from the last result on …)") and chat-relay.mjs:32-36 (on a `result` line, `keep()` clears `turn` and then pushes the result line itself, so the last result is always replayed); server.mjs:3232 (`chatAttach(... fresh: false)`), whose lines go through `chatOnLine()`. — Two cases. (1) A dashboard restart (`npm run restart` after every merge) less than 15 minutes after a lead reply (CHAT_IDLE_MS, server.mjs:3089). (2) A restart during the lead's second or later turn. In both cases the relay sends the previous `result` again. The Step 5 `result` branch then adds a second `lead-reply` with a new `at`, so `eventLine()` prints a new `HH:MM` and the 3a rule "a line you saw before is not a new event" does not catch it. The conductor gets "lead chat done" twice and can act twice (for example, write the owner message again). — Fix: give the result a key, and add the event only when the key is new. Save `lastResultKey` in the lead chat state next to `lastAskId`. Use `j.uuid` when it is there, else `session_id + ':' + num_turns + ':' + duration_ms`. Let the fake `claude` write a `uuid` (`'r' + seq`) in its `result` line. Add one e2e case: a lead turn ends, the server restarts while the lead chat is still open, and `events.jsonl` still has one `lead-reply`. Extend "A restart keeps the lead chat": the second turn is in progress during the restart, and there is still only one `lead-reply` for turn 1.

### Non-blocking concerns

- [Wiring] Step 4 does not import `ownerQuestions` from `./conductor.mjs`, but Steps 9, 10 and 11 call it. — Plan Step 4 ("import `LEAD_SLUG`, `GO_CONDITION`, `leadIntroText`, `ownerDecisions`") against the Wiring table row, which lists `ownerQuestions()`. Without the import, the call fails at run time with a ReferenceError. — Add `ownerQuestions` to the import list in Step 4.
- [Consistency] The go list check and the watcher check compare different things. Step 11 sets `held: 'changed after dash launch'` from `git hash-object` of the **local** file. The watcher (Step 10, D4) compares the **`origin/<base>`** blob. — Plan Steps 10 and 11. Two cases go wrong. A local edit that is not pushed shows "changed after dash launch", but the watcher still starts the plan. A change that is pushed but not in the local working copy shows "starts at the next check", but the watcher holds it. — In Step 11, compare `rev-parse origin/<base>:<rel>` (the local ref, no fetch) with `blob`, as the watcher does.
- [Edge case] The watcher's blob check reads a remote-tracking ref that nobody fetches between ticks. — Step 10 uses `goBlob()` = `rev-parse origin/<base>:<rel>`. The watcher does no fetch, and `pullRoot()` runs only on a merge (server.mjs:2681). `auto-pipeline.sh` fetches before the worktree (`$BASE_REF`, auto-pipeline.sh:717). So a pushed edit after `dash launch` is not seen, and the run uses the new content. D4 says "a plan changed after dash launch does not start". The risk is low (only the owner pushes), but the claim is wrong. — Do one best-effort `git fetch -q origin <base>` per project per tick when it has go plans (await part, before `fence()`), or change the D4 wording to "changed and fetched".
- [Gap] The go list does not show the plan 100001 lane hold. Contracts and Step 11 say `held: null` means "starts at the next check". A go plan that the lane check holds (`watch.json` `held[slug]`, plan 100001 D7) shows "starts at the next check" for each tick of the hold. — Contracts `go` row; plan 100001 lines 38 and 141. — Add `held: 'lane: ' + loadWatch(proj).held[slug].reason` when that entry is there. A 4-run-limit wait can stay as it is, or show `waits for a free run slot` when `runningCount >= WATCH_LIMIT`.
- [UI bug] The **Open** and **Conductor** buttons do not repaint the checklist. — app.js:6287-6292: `renderChecklist()` returns early when `key === body._ck`, and the key is only the ledger answer. `ckChat` is not part of it, and Step 15 does not reset `body._ck`. `syncChat()` runs before the early return, so the chat changes, but the box keeps the old buttons: the **Conductor** button from Step 14 never shows. `checklistHtml(d)` also cannot know `ckChat` unless it gets it as an argument. — In the `[data-lead]` handler, set `body._ck = null` (as `#ckCond` does at app.js:6301), and pass `ckChat` into `checklistHtml(d, ckChat)`. Update the page test.
- [Edge case] The conductor sees only 200 characters of the lead report. `eventLine()` cuts every value to 200 characters (conductor.mjs:22, 49). The lead report (plan file, status, decisions, questions) is longer, so the `lead-reply` line the conductor gets drops the status and the questions. — Say in the Step 2 intro: "after a lead-reply event, read the full report with `dash lead <project>`". `dash lead` already prints the full `lastReply`.
- [Accuracy] `clip(s, 1000)` is not a cut to 1,000 characters. — server.mjs:3390 adds `"\n… (n more characters)"`. The stored text is longer and has a line break (`eventLine` removes it later). — Write "with `clip()`" or use `.slice(0, 1000)`.
- [Discrepancy] The Wiring table says "AGENTS.md Commands row exists (`dash.mjs ledger`)". — The root AGENTS.md Commands table has no `dash.mjs` row (only `.claude/settings.json:32` allows it). — Correct the claim, or add a `dash.mjs` row to the AGENTS.md Commands table in this change (the AGENTS.md rule: "Add it here … in the same change that adds it").
- [Estimate] The 3,000-character intro bound (D15) has no measurement. My rough sum is about 1,700 characters for today's intro with 20 shown names of 40 characters and a 200-character path, plus about 1,250 for the Step 2 additions. That is close to 3,000. — Count the Step 2 text before the run, or make the test assert the measured length plus a margin, so the run does not have to choose between a failing test and cutting text.
- [Consistency] "Given" is not defined for `chatKind()`. Today's GET code tests `group != null` (server.mjs:4590-4592), and `searchParams.get()` gives `null` while a POST body gives `undefined`. — In Step 4, say "given = `!= null`" for both `group` and `lead`, and lower-case the group, as `CHAT_POSTS` does (server.mjs:4710). Also lower-case `group` in `conductorAsk()` (Step 8), as `/api/conductor` does (server.mjs:4692).
- [Edge case] The plan template has no `## Decisions taken for the owner` section. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md` and `skill-auto-validate-plan/SKILL.md` do not have either section heading (grep). Only the lead intro asks for the section. The validator of the lead's own repo can flag it as an unknown section, or not check it. This is acceptable as D17's hand-over point, but the Harness constraints should say that only the browser test proves the section is written.

### Edge cases the plan should address

- A dashboard restart while a lead chat is open and idle (less than 15 minutes after its reply), or while it runs its second turn. Today the relay replays the last `result`, and the conductor gets a second `lead-reply`. This is the blocking item above.
- A go plan that the lane check holds. The checklist must not say "starts at the next check" for the whole hold.
- A plan whose local file differs from `origin/<base>` after `dash launch` (an edit that is not pushed). The go list and the watcher must agree.
- `dash send --new` while the old lead relay is still ending. `chatRestart()` kills the child, and `chatReattach()` takes the newest relay first (server.mjs:3219-3221). Say in one line that a restart in between keeps only the new session.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (apart from the AGENTS.md `dash.mjs` row claim, and the 100001 symbols, which are not merged yet: Step 0 checks them)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `conductorState` has one caller at server.mjs:1566; the `conductorSettings` deepEqual at conductor.test.mjs:32/36; the POST answer at conductor.test.mjs:582; introText at conductor.test.mjs:126/134)
- [ ] Wiring & registration matches the code (the `ownerQuestions` import is missing in Step 4)
- [x] Scope stays inside the goal; no open decision is taken silently (the 3b open decision was given to the planner; the parent has no open 3b item left)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (403 cross-site and the non-owner dashboard cases are listed)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (no test for the replayed `result`)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-130001-conductor-lead-chats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make lead-reply happen once per result. The chat relay replays the last `result` line on every reconnect (apps/dashboard/chat-relay.mjs:15-16, 32-36), so a dashboard restart adds a second lead-reply. In D10 and Step 5, save `lastResultKey` in the lead chat state (j.uuid, else session_id + ':' + num_turns + ':' + duration_ms) and add the event and lastReply only when the key is new. Let the fake claude write `uuid: 'r' + seq` in its result line. Add an e2e case: a lead turn ends, restart the server while the lead chat is open, and events.jsonl still has one lead-reply. Extend the restart case with a restart during turn 2. (evidence: apps/dashboard/chat-relay.mjs:32-36, apps/dashboard/server.mjs:3232, 3809-3820)

SHOULD FIX:
1. Add `ownerQuestions` to the Step 4 import list from ./conductor.mjs (it is used in Steps 9-11; the Wiring table already lists it).
2. In Step 11, compute `changed after dash launch` from `rev-parse origin/<base>:<rel>` (the local ref, no fetch), not from `git hash-object` of the local file, so the checklist agrees with the watcher (Step 10).
3. In D4 and Step 10, do one best-effort `git fetch -q origin <base>` per project per tick when it has go plans (await part, before fence()), or change the D4 claim to "changed and fetched".
4. In Contracts and Step 11, give `held` the lane hold of plan 100001 (`watch.json` held[slug].reason) so a held go plan does not show "starts at the next check".
5. In Step 15, set `body._ck = null` in the [data-lead] handler (as #ckCond does, app.js:6301), and pass ckChat into checklistHtml(d, ckChat), so the Open and Conductor buttons repaint (app.js:6287-6292 returns early on the same ledger answer).
6. In the Step 2 conductor intro, add: after a lead-reply event, read the full report with dash lead <project> (eventLine cuts values to 200 characters, conductor.mjs:22/49).
7. Replace "clip(..., 1000)" with ".slice(0, 1000)", or say that clip() adds a "… (n more characters)" line (server.mjs:3390).
8. Correct the Wiring table: AGENTS.md has no dash.mjs row in Commands. Add the row in this change, or drop the claim.
9. Count the Step 2 intro text with 20 shown names of 40 characters and a 200-character path, and set the D15 bound from that count.
10. In Step 4, define "given" for chatKind() as `!= null` for both group and lead, and lower-case the group. Lower-case the group in conductorAsk() (Step 8) too.

ADD THESE EDGE CASES:
- A dashboard restart while a lead chat is idle but open, or during its second turn: one lead-reply per result.
- A go plan held by the lane check: the go list shows the hold, not "starts at the next check".
- A go plan with a local edit that is not pushed: the go list and the watcher agree.
- dash send --new while the old relay is still ending: after a restart, only the new session stays.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
