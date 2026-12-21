**Validation round:** 4

## Plan validation: 20261220-182321-telegram-launch-and-allow.md

**Verdict:** APPROVE WITH CHANGES

Focus: the round 3 edits (async `launchPlans()` with `{ force }`, the fail-closed origin PO read, `failedStartRetry()` in `launchBlock()`, `askShown(request, id, { tools, title, link })` with the literal `<pre>` block, the Launch scan on `cardPlain()` with short mode, the colliding Launch labels, the docs step). Each was checked against the code. Step numbers and cross-references are consistent: Decisions name steps 4, 5, 6 and 8 correctly, Tests name steps 3 and 4 correctly, and Affected files and Wiring match the steps. No finding rejected in rounds 1 to 3 is raised again.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / stale fact] Step 1 and step 2 say the ▶ Start now branch "today is an uncommitted change of the main checkout, not on `origin/main`" and make its move conditional. That is no longer true: commit 52a0290e "feat(launch): add Start now to start a waiting plan past the launch gate" is on `origin/main` (`git log origin/main`: 358ab1de, 52a0290e, 2e828fd3), and `git grep "b.force === true" origin/main -- apps/dashboard/features/launch/routes.mjs` finds it (apps/dashboard/features/launch/routes.mjs:662-685; the test `POST /api/launch with force` at routes-launch.test.mjs:499). The conditional now resolves to "yes", so the run still does the right thing, but the text is wrong. — Make the move of the `force` branch unconditional and drop the "uncommitted" wording.
- [Ambiguity → duplicate button] Step 5: "a card may give `acts` itself (`card.acts`)" and "Keep the plan 2 acts (resume, status) as they are", with `acts: [{ a: 'launch', … }, …, { a: 'status' }]`. Today `sendCard()` pushes `status` for every `conductor` card with a group (apps/dashboard/features/telegram/routes.mjs:76). When the implementer adds `card.acts` to the computed list, the conductor card gets Status twice. — Say that `card.acts`, when given, replaces the computed list (only while `lock`), and add an assert in the Launch test that the card has exactly one Status button.
- [Behavior not documented] The Launch scan reads `cardPlain({ text }, { short: c.short })`. The first line of a conductor card is always `<group> · the conductor asks you` (routes.mjs:235), so with **Short messages** on (docs/plans-dashboard.md:858) a conductor card never gets a Launch button. That follows the rule "a plan the owner cannot see gets no button", but step 11 does not tell the owner. — Add to step 11: "With Short messages on, a conductor card has no Launch button: the plan names are not on the card."
- [Wrong refusal text] Step 5 reads the origin PO copy at `origin/<planBase(text) || pipelineBase(proj)>` but the push read at `origin/<pipelineBase(proj)>`. A sprint plan (`Base: sprint/x`) that is on `origin/main` but not yet on `origin/sprint/x` passes the push read and then fails the `show` with exit 128. The plan refuses with "the origin copy of the plan cannot be read: try again" and says "the push read already found the file on origin", which is not true for that base. The plan stays held, so this is safe, but the text is wrong until the watcher saves `mergeWait`. `poCheck()` tells the two cases apart with `ls-tree` (apps/dashboard/features/watcher/watcher.mjs:348-355). — Either use the `ls-tree` exit-code split of `poCheck()` and refuse with "the plan is not on origin/<planBase> yet", or say that the refusal text covers this case.
- [Units] Step 5 says `commitAt` comes from `gitIn(... '--format=%ct' ...)`. `failedStartRetry()` wants milliseconds (apps/dashboard/core/failed-start.mjs:31, 47-50), and `conductorLaunch()` multiplies by 1000 after a `/^\d+$/` check (apps/dashboard/features/conductor/routes.mjs:740-742). "Read as `conductorLaunch()` reads it" covers this, but name it: `commitAt` = seconds × 1000, or null.
- [Start guard gap] `conductorLaunch()` also refuses any watcher start record that is not a retry: `launched[slug] && !retry` → "the watcher started this plan already" (conductor/routes.mjs:745). `launchBlock()` refuses only a `failed` record, and relies on the run report, the worktree, the launch line and the `launches` map. A watcher record in another state while the launcher has not yet made the report or the worktree is not covered. — Add the same check (a `launched[slug]` record that is not a retryable failed one refuses), or say why the other checks cover it.
- [File size] apps/dashboard/features/telegram/poll.test.mjs has 733 lines (`wc -l`). Step 10 and the Tests section add about 20 end-to-end cases, so the file goes well over 800 lines. apps/dashboard/AGENTS.md: "A change that takes a file over about 800 lines splits that file first, or names the split as an open item." Other test files of the repo are split (`dashboard-page-sprints-a/b.test.mjs`). — Put the new cases in a new file, for example `features/telegram/poll-launch-ask.test.mjs`, with its helpers taken from the current file. Then add it to Affected files and How to verify.
- [Cost of the scan] Step 5 limits the buttons to 3, but not the number of slugs checked. Each check can make up to four git calls of 15 s (`cat-file`, `fetch`, `cat-file`, `show`). A conductor message that lists 10 plan slugs (a status summary) runs up to 40 git calls before the card goes out. The caller does not await (conductor/routes.mjs:484), so nothing hangs, but the card can come minutes late. — Run the git reads only for the slugs that pass the sync checks, and stop after the first 3 slugs that pass (or check at most 6).
- [Wording] The HELP_TEXT line "Launch puts a plan in the launch line" is wrong while the queue is off (step 6 answers "Launch: started"). — "Launch starts a plan, or puts it in the launch line."
- [Not verified] The header lane line says "R1 size: 15 files"; the Affected files list has 16 entries (15 plus the changelog). I did not run `lane-check.mjs` (reading only). — Run `node .claude/scripts/lane-check.mjs plan <plan>` to confirm.
- [Duplicate test line] Tests → "Launch refused at the tap" lists "a failed watcher start" and later "a failed watcher start of a plan that did not change". — Keep one.

### Edge cases the plan should address

- A slug cut by the text cut: `cardText()` can cut inside a long line with no space (telegram.mjs:63-71). `…20261220-101010-0420-refunds-v2` can become `…20261220-101010-0420-refunds…`, and that matches another real plan `20261220-101010-0420-refunds`. — Drop a match that ends just before the added `…`.
- Two conductor messages of one group close together: each scan awaits git, so the second card can go out before the first, and both claim held run cards in their own order. — Say that the claim still happens with no await between load and save (it does), and that the order of the two cards is not kept.
- More than 3 ready plans on one card: there is no test that the fourth gets no button. — Add one case.
- A plan whose `plansDir` is not `<root>/.plans`: the push read `'.plans/' + slug + '.md'` always fails and refuses "push it first". `pushCheck()` skips this case (watcher.mjs:372). — Refuse with a clear text, or use the path from the root for both reads.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the stale "uncommitted" Start now note)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `/api/launch` callers, `readBot()`, `cardButtons()`, `HELP_TEXT` is read only through its constant in the tests)
- [x] Wiring & registration matches the code (every new `TELEGRAM_NEEDS` key is in `CTX` of server.mjs; `chatAnswer` is in `chatActionsRoutes()`'s returned object (chat-actions.mjs:548) and not yet in `CTX`; `telegramNow` is in `CTX`; the `CHAT_SESSION_NEEDS` test of routes-chat-session.test.mjs:16-24 will need `telegramNow`, which step 9 adds)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/launch` answers kept)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (add the short-mode sentence)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in .claude/settings.json:38; no deny rule matches)
- [x] Release note step present

```
Update the plan at .plans/20261220-182321-telegram-launch-and-allow.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In steps 1 and 2, make the move of the Start now (`force`) branch unconditional: it is on origin/main now (commit 52a0290e). Remove the words "today it is an uncommitted change of the main checkout, not on origin/main". (evidence: git log origin/main; apps/dashboard/features/launch/routes.mjs:662-685; routes-launch.test.mjs:499)
2. In step 5, say that `card.acts`, when given, replaces the computed acts of sendCard() (only while the server holds the lock), so a conductor card gets one Status button, not two. Add an assert of exactly one Status button to the Launch test. (evidence: apps/dashboard/features/telegram/routes.mjs:74-76)
3. In step 11, add: with Short messages on, a conductor card has no Launch button, because the card shows only its first line. (evidence: routes.mjs:235; docs/plans-dashboard.md:858)
4. In step 5, for the origin PO read at a base other than pipelineBase(proj), tell "the file is not on origin/<planBase>" apart from "the blob cannot be read" with the ls-tree exit code, as poCheck() does, or change the comment "the push read already found the file on origin" and the refusal text to cover that case. (evidence: apps/dashboard/features/watcher/watcher.mjs:344-355)
5. In step 5, say that commitAt is the %ct seconds times 1000 after a /^\d+$/ check, or null. (evidence: apps/dashboard/features/conductor/routes.mjs:740-742; apps/dashboard/core/failed-start.mjs:31)
6. In step 5, add the refusal of conductorLaunch() for a watcher start record that is not a retryable failed one ("the watcher started this plan already"), or say why the other checks cover it. (evidence: apps/dashboard/features/conductor/routes.mjs:745)
7. Put the new poll cases in a new test file (for example features/telegram/poll-launch-ask.test.mjs): poll.test.mjs has 733 lines and would go over 800. Add the file to Affected files and How to verify. (evidence: apps/dashboard/AGENTS.md "A file stays under about 800 lines"; wc -l poll.test.mjs)
8. In step 5, run the git reads only for the slugs that pass the sync checks, and stop after the first 3 that pass (or check at most 6 slugs). (evidence: apps/dashboard/features/conductor/routes.mjs:484)
9. Change the HELP_TEXT line in step 3 to "Launch starts a plan, or puts it in the launch line." (evidence: step 6 answers "Launch: started" while the queue is off)
10. Remove the second "a failed watcher start" item of Tests → "Launch refused at the tap"; it repeats the first one.

ADD THESE EDGE CASES:
- A slug that the text cut shortens (a match that ends just before the added `…`) gets no button: it can name another real plan.
- More than 3 ready plans on one conductor card: the fourth gets no button (test).
- Two conductor messages of one group close together: the card order is not kept; the claim of held cards stays without an await between load and save.
- A project whose plansDir is not <root>/.plans: refuse with a clear text, or use the path from the root in both git reads.

Do not change anything the validation did not flag.
```
