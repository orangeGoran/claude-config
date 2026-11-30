**Validation round:** 1

## Plan validation: 20261130-130001-conductor-lead-chats.md

**Verdict:** APPROVE WITH CHANGES

The plan is detailed and nearly all symbols, paths and routes it names exist on main as stated. The 3a base (`groupChatProj`, `CHAT_POSTS`, `chatWho`/`chatQs`/`chatMetaKey`, `introText`, `conductorDeliverOnce`, `ownsConductors`, `pipelineBase`, `autoMode`, `jumpCards` `cat-file -e`) is real. Two blocking gaps remain: (1) the lead intro collides with the existing slash-command rule of the intro block, and (2) a held go plan would notify every tick after plan 100001 merges. One more test break is not listed under Breaking changes.

### Blocking issues

- [Discrepancy / Reference implementation] The lead intro reuses the conductor intro block, but every lead request starts with a slash command. — `apps/dashboard/server.mjs:3943-3950`: when `q.startsWith('/')`, the intro is NOT prepended (`owed = true`). The message goes alone and the intro waits for the next non-slash message. The existing test `apps/dashboard/test/conductor.test.mjs:768` pins this rule. — Plan Step 5 says "the intro block runs for `proj.isGroup || proj.isLead`" (the same block). But Example step 4, D9, the E2E case "Lead send starts a lead chat … one user message that is the lead intro, a blank line and the request", and the Browser test all send `/skill-1-plan …` as the first message. With the mirrored block, the lead never gets its intro while the conductor only sends `/skill-1-plan` requests. With an intro in front, `/skill-1-plan` is no longer at the start of the message, so Claude does not run it as a slash command. Either way the E2E case and the Goal cannot both hold. — Fix: decide and write down one rule for the lead. Recommended: when a new lead session gets a message that starts with `/`, send the intro as its own first turn (or put the intro after the command as plain text), and keep the command at the start. Another option: the conductor sends plain text ("Plan #41 … with /skill-1-plan, --max-rounds 2") and the intro tells the lead to call the Skill tool. Then update D9, Step 5, Example step 4, the E2E expectation and the docs to match.
- [Edge case / dependency 100001] A go plan that a lane holds notifies on every tick. — Plan 100001 Step 5 (`.plans/20261130-100001-watcher-lane-followups.md:134`): "when `parseWaitsFor(text)` is null, also `delete next.met[p.slug]; delete next.waits[p.slug]; delete next.held[p.slug];`". Its Step 6(f) (`:141`) writes a new `auto-launch-held` event and a "held" notification when no saved hold has the same key. — Plan Step 10 puts the go branch inside the `if (!conds)` branch "before its `continue`", which is after 100001's deletes. So `next.held[slug]` is cleared on each tick, and each tick (60 s) gives a new `auto-launch-held` event (into the conductor queue too) and a macOS notification for as long as the files are held. The Harness constraints (`:219`) explicitly skip testing the lane hold of a go plan, so no test catches it. — Fix: in Step 10, run the go check before 100001's deletes and keep `next.held[p.slug]` for a go plan (delete only `met`/`waits`). Add one watcher test: a go plan held by a lane (use 100001's `lanesFake`) gives one `auto-launch-held` and one notification over 3 ticks.

### Non-blocking concerns

- [Breaking changes] An existing test that the plan does not list breaks. — `apps/dashboard/test/conductor.test.mjs:582` `assert.deepEqual(r.body, { ok: true, conductor: { on: true, freshAtTokens: 200000 } })`. Step 8 adds `maxRounds` to that answer. — Add it to Breaking changes and Step 17 (expect `maxRounds: null`).
- [Permissions vs Goal] D7 runs a lead chat in `default` mode with the repo's allow rules. This repo allows `Edit(./**)` (`.claude/settings.json:6`), but the template `skills/bootstrap-project/templates/core/dot-claude/settings.json:4` takes its allow list from the interview (`@@SETTINGS_ALLOW@@`). So in another repo, each plan write or `codex exec` can show a permission card. Example steps 5–6 and the Browser test assume the lead writes and validates with no owner click. Not verified for other repos. — Say in D7 that a repo without edit rules gets "asks you" cards for each write (the owner answers in the lead chat), or pick `acceptEdits` for lead chats.
- [Shell] Example step 4 shows `dash send acme-api /skill-1-plan #41 language support --max-rounds 2` with no quotes. In Bash, ` #41` starts a comment, so the lead gets only `/skill-1-plan`. The intro (Step 2) uses `send <project> "<text>"` with quotes. The E2E test passes because it spawns with an argument list. — Quote the text in the Example and the docs example. Also add one line to the intro: "quote the text".
- [Stale origin ref] D2's push check `git cat-file -e origin/<base>:<rel>` reads the local remote-tracking ref (`server.mjs:1720` has the same limit). A plan pushed from another clone or the GitHub web UI gives 409 `push the plan to <base> first` until the next fetch. — Run `git fetch origin <base>` in `conductorLaunch()` before the check (in a `try`, with the 120 s `gitIn` timeout), or name the limit in the refusal text and the docs.
- [Failed go launch] After a failed launch (`launched[slug].state === 'failed'`, `server.mjs:2726-2731`), the route answers 409 `the plan has a run already`, and the go entry is ignored for good. — Give a clearer 409 for `state: 'failed'` (for example `the watcher tried to start this plan and failed: start it by hand`). Also list the failed go in the checklist.
- [Checklist go list] `conductorState()` `go` (Step 11) shows "Starts at the next check" for a go plan that is now parked, proposed, or has a new `Waits for:` line. The watcher will not start it then. — Filter these out, or show their reason, in Step 11.
- [Step 15 field name] "reset to `null` when … the project is not in `d.leads`": the field is `d.conductor.leads` (Contracts line 82). — Fix the path.
- [chatMessage plan check] `server.mjs:3933-3935` runs the "a run or another chat is working in this plan" check when `<plansDir>/lead.md` exists. The lead project keeps the repo's real `plansDir` (Mirror, D6), so a plan named `lead.md` with a live run blocks the lead chat. — Skip that check for `proj.isLead`, as D6 already avoids the `lead` slug clash for the state folder.
- [Go file writes] `CONDUCTOR_IO.write` uses the fixed temporary name `f + '.tmp'` (`server.mjs:1461`). D3 says that any dashboard writes `conductor-go.json`, so two dashboards can race on one temporary file. `saveConductor()` (`server.mjs:1447`) uses `.tmp.<pid>`. — Write the go file with a per-process temporary name.
- [Notification test vs harness] The E2E "Owner ask" case (conductor.test.mjs) checks that only the first ask notifies through a fake `DASH_NOTIFIER`. But the conductor.test env sets `DASH_NO_NOTIFY: '1', DASH_NOTIFIER: ''` (`conductor.test.mjs:377`), and the Harness constraints say the other tests run with `DASH_NO_NOTIFY=1`. With `DASH_NO_NOTIFY`, `notifyMac()` returns at once (`server.mjs:2451`), so `notified` would read true and prove nothing. — Move that assertion to watcher.test.mjs (`mainEnv()`, `:118`), or give the case its own env. Define `notified` as "a notifier call was made".
- [Reattach replay] After a restart the relay replays the running turn through `chatOnLine()` (`server.mjs:3864`). A replayed `can_use_tool` gives a second `lead-asks` event. — Accept it (the 3a queue is at least once) and say so, or skip `leadEvent` for replayed lines.
- [Docs / parent] Step 19 marks 3b "built" in the parent plan, but the parent's "Open decisions" line `- 3b: whether dash launch from the conductor needs a confirm step.` (`.plans/20261129-172836-conductor-parent.md:42`) stays open. `docs/roadmap.md:31` names only 3a as built. — Mark the open decision as taken (D1) and add 3b to the roadmap line.
- [Test pick] The page tests pick `chatWho`/`chatQs`/`chatMetaKey`/`hasChat` with single-line regexes (`apps/dashboard/test/dashboard.test.mjs:3729`). — Keep the new forms and `chatNoPlan` on one line each, or say that the pick changes.
- [Coverage] No case tests `GET /api/lead?project=nobody` → 400, or `POST /api/conductor/ask` with a bad group → 400. — Add both to the "Routes" case.

### Edge cases the plan should address

- A lead chat's session is resumed for every request (Step 7 sends to the saved `a.current`). It has no fresh-session rule like the conductor (3a). Its context grows across many plans until auto-compact. Say whether that is accepted for 3b.
- `/skill-1-plan` asks the owner through AskUserQuestion. In a lead chat this is a `can_use_tool` card (`lead-asks` with tool `AskUserQuestion`). The conductor cannot answer it. Name this in the docs and the intro.
- The go plan's `Waits for:` line is added after the go: the go entry stays in the file, and the plan follows the normal waits path (an `auto-launch` with no `by`). The checklist must not still say "Starts at the next check".
- A body with both `group` and `lead` in `chatKind()`: pick one rule (400 is safest).
- An owner message that only closes the ask (D11) also closes it when it does not answer it (for example "hello"). Accept it, or document it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (one wrong field path, `d.leads`)
- [ ] Reference implementation mirrored, deviations justified (the intro block's slash-command rule is not handled for the lead)
- [ ] Breaking changes for changed symbols listed (consumer search done): `conductor.test.mjs:582` is missing
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (D1 takes the parent's 3b open decision openly, as the owner allowed)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (GET /api/lead 400 and ask with a bad group are missing; no auth exists by design, 4A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (roadmap line not updated; non-blocking)
- [x] Contracts respected (no shared contract source; shapes are listed)
- [x] "How to verify" commands are real and can fail

Dependency on plan 100001: the `- **Waits for**:` header line and the Step 0 `laneHold` base check, which stops with `BLOCKED`, handle the order well. Plan 100001 is not merged, so the exact text of steps 5 and 6 after it is not verified. The held-notification loop above follows from 100001's Step 5 and Step 6(f) as written.

```
Update the plan at .plans/20261130-130001-conductor-lead-chats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Solve the clash between the lead intro and slash commands. Today chatMessage() sends a message that starts with "/" alone and keeps the intro for the next message (server.mjs:3943-3950, test conductor.test.mjs:768). Every lead request starts with /skill-1-plan, so the lead would never get its intro. Choose one rule: the intro as its own first turn, the command kept first with the intro after it, or a plain-text request in which the lead calls the Skill tool. Update D9, Step 5, Example step 4, the E2E case "Lead send starts a lead chat…", the Browser test and the docs to match. (evidence: apps/dashboard/server.mjs:3943-3950)
2. In Step 10, run the go-plan branch before plan 100001's Step 5 deletes in the `!conds` branch, and keep next.held[slug] for a go plan (delete only met and waits). Else each tick gives a new auto-launch-held event and a notification for a held go plan. Add a watcher test: a lane holds a go plan, and over 3 ticks there is one auto-launch-held event and one notification. Remove the Harness line that skips this case. (evidence: .plans/20261130-100001-watcher-lane-followups.md:134 and :141)

SHOULD FIX:
1. Add apps/dashboard/test/conductor.test.mjs:582 (the POST /api/conductor answer deepEqual) to Breaking changes and Step 17 (it gets maxRounds: null). (evidence: conductor.test.mjs:582)
2. In D7, say that a repo whose allow rules have no edit rule gets "asks you" cards for each plan write. Or use acceptEdits for lead chats. (evidence: skills/bootstrap-project/templates/core/dot-claude/settings.json:4)
3. Quote the text in the dash send examples (Example step 4, docs). Tell the conductor in the intro to quote the text: an unquoted #41 starts a shell comment.
4. In conductorLaunch(), fetch origin <base> before the cat-file push check, or name the stale-ref limit in the 409 text and the docs. (evidence: server.mjs:1720)
5. Give a launch that failed before (launched[slug].state === 'failed') its own 409 text, and show it in the checklist. (evidence: server.mjs:2726-2731)
6. In Step 11, leave out of the go list the go entries whose plan is parked, proposed or has a Waits for line, or show why each one waits.
7. In Step 15, change d.leads to d.conductor.leads.
8. Skip the "a run or another chat is working in this plan" check of chatMessage() for proj.isLead. (evidence: server.mjs:3933-3935)
9. Write conductor-go.json with a per-process temporary name, as saveConductor() does. (evidence: server.mjs:1447, 1461)
10. Move the "only the first ask notifies" assertion to watcher.test.mjs (mainEnv with the fake notifier), or give that case its own env. Define `notified`. (evidence: conductor.test.mjs:377, server.mjs:2451)
11. Say how a replayed can_use_tool after a restart is handled (a second lead-asks is accepted, or it is skipped). (evidence: server.mjs:3864)
12. In Step 19, also mark the parent's open decision for 3b as taken (D1), and add 3b to the docs/roadmap.md line. (evidence: .plans/20261129-172836-conductor-parent.md:42, docs/roadmap.md:31)
13. Keep chatWho, chatQs, chatMetaKey, hasChat and chatNoPlan on one line each, so the page tests can pick them. (evidence: dashboard.test.mjs:3729)
14. Add GET /api/lead?project=nobody → 400 and POST /api/conductor/ask with a bad group → 400 to the Routes test.

ADD THESE EDGE CASES:
- The lead session grows across many requests (no fresh-session rule): accept it or say what happens.
- An AskUserQuestion from /skill-1-plan in a lead chat is a lead-asks card. The owner answers it, and the conductor cannot.
- A Waits for line added to a plan after its go.
- A body with both group and lead in chatKind() (answer 400).
- An owner message that does not answer the ask still closes it.

Do not change anything the validation did not flag.
```
