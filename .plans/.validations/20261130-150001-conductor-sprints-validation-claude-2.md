**Validation round:** 2

## Plan validation: 20261130-150001-conductor-sprints.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan and reach the Decisions, Contracts, Steps and Tests sections: `planRows()` with archived rows and the `Sprint:` filter (D10), the bare-ref match, the `bindSprintBox` stub, the kept state of a sprint with errors, `noteRecover()`, the lower-cased group, the `GET` method check, `parseTime`/`parseRef` exports, the saved-state join, no count limit, and priority 99. Two new problems remain. First, one end-to-end watcher test cannot pass on correct code. Second, one "How to verify" grep cannot match the code that Step 7 asks for. Neither one makes the feature wrong.

### Blocking issues

- [Tests] The watcher test "The free slot goes to the sprint plan" says that `argsOf(web)` is `['--to-pr zzz.md']` "and stays so for 3 ticks". This cannot pass on correct code. `PIPE_SCRIPT` only logs its arguments and exits 0 (`apps/dashboard/test/watcher.test.mjs:82`). On exit code 0, `launches.delete(key)` runs (`apps/dashboard/server.mjs:832`). The `pending` record in `next.launched` does not count as running: `runningCount()` counts only `live`, `launch.state === 'starting'` or a fresh `running` report (`apps/dashboard/watch.mjs:97-102`). `startedNow` lives for one tick only (`server.mjs:2769-2771`). So at the next tick, running is 3 again (r1–r3) and `aaa` starts. Fix: assert the order of the launch lines instead (the first line is `--to-pr zzz.md` and `aaa` comes after it, or comes after the `report(web, 'r1', …)` step). Another fix: write `report(web, 'zzz', 'RUNNING')` before the next tick can run (this is racy). The order assertion still fails without `slotOrder()`, because `aaa` sorts first by slug.
- [How to verify / Wiring] `grep -n "sprintTick(g)" apps/dashboard/server.mjs` (plan line 259) cannot match the call that Step 7 asks for, `await sprintTick(g, st)` (plan line 168). `sprintTick(g)` is not a substring of `sprintTick(g, st)`, so this verify step fails on correct code. The Wiring table (line 144, `sprintTick(group)`) and the Mirror list (line 107) also give the old one-argument signature. Fix: use one signature everywhere (`sprintTick(group, st)`), and grep for `sprintTick(g, st)` or `sprintTick(g`.

### Non-blocking concerns

- [Wiring] Step 4 (line 165) adds only `ticketKey` to the `./groups.mjs` import. The Wiring table (line 139) and Affected files (line 120) also name `planRows`, and Steps 5 and 7 call it. Suggestion: Step 4 says "add `ticketKey` and `planRows`".
- [Logic] D6: the default priority is "the highest priority of the group's active and proposed sprints plus 1". When `propose-sprint` replaces a proposed sprint of the same name, its own old priority counts, so each new proposal moves it down by 1 (1 → 2 → 3). The e2e test "A second propose-sprint with the same name replaces it" does not check the priority. Suggestion: leave out the sprint that is being replaced, and assert `(priority 1)` on the replace.
- [Logic] D9: the deadline checkpoint has the fixed id `deadline`. When the deadline is missed and the owner moves the deadline later with ✎ Edit, `missed.deadline` stays in the state. When the new deadline also passes, no second missed notification comes. This contradicts "an edit of a checkpoint makes a new checkpoint". Suggestion: id `deadline <deadlineText>`, and the same in the tests.
- [Logic] D7 checks only that the deadline is in the future at Confirm. A sprint proposed at 09:00 with a checkpoint at 10:00, and confirmed at 11:00, gets a `sprint-checkpoint-missed` notification at the first tick. Suggestion: Confirm refuses (409 `a checkpoint time has passed: edit it first`), or the docs say so.
- [Logic] D10: an `@<project>` that is not a project of the group (a typo such as `@acme-wb`) makes the ticket never done. Its checkpoints then go missed with no hint. Suggestion: `sprintsState()` adds an error `unknown project <name>` (and Confirm then refuses).
- [Robustness] D5/Step 2: `sprintText()` writes the goal and the cut rule as lines of their own. A goal or cut such as `## Holds`, or a value with ```, changes the section structure. `parseSprint()` can then accept a file that has lost its cut rule. Suggestion: `sprintText()` returns `bad <field>` for a value that starts with `## ` or holds ```.
- [Race] Step 5 builds `{ text, stamp: CONDUCTOR_IO.stat(f) }` but does not give the order. `addNote()` takes the stamp before the read (`apps/dashboard/conductor.mjs:241-242`). When the read comes first, an edit between read and stat goes into the stamp, and `writeIfUnchanged()` then replaces it. Suggestion: "stat first, then read".
- [Logic] Step 6/D6: an existing file whose Status is missing or bad gives `409 sprint <name> is <status>` with no status value. Suggestion: name the case (`… has no good status: the owner edits it with ✎ Edit`).
- [Logic] Step 7 returns at once when the group has no active sprint. So the drop of ended entries (D9) runs only while some other sprint is active. This is harmless, but the text of D9 suggests that the drop always runs. Suggestion: say so, or do the drop before the early return.
- [Tests] "Missed, then reached": the active sprint's deadline checkpoint covers the same single ticket. So the merge gives two `sprint-checkpoint` events (the checkpoint and `deadline`), not "one". Suggestion: count by `id`.
- [Docs] Step 15 changes "(planned)" to "(built)" in the parent entry 3c, but the entry keeps the path `.plans/20261130-150001-conductor-sprints.md` (`.plans/20261129-172836-conductor-parent.md:36`). After the run, the plan is in `.plans/done/`. Suggestion: update the path too, as the roadmap line of Step 15 does.
- [Cost] Step 7 calls `buildStateBody()` in the watcher tick. That also calls `enqueueMissingSummaries()` (`server.mjs:706`). `ledgerState()` already does this, so it is not new behaviour. Name it in D17 so that the cost is known.

### Edge cases the plan should address

- Confirm after a checkpoint time has passed (instant missed notification).
- The deadline moved after a missed deadline (the fixed `deadline` id hides the second miss).
- An `@project` that is not in the group.
- A goal, cut or hold value that starts with `## ` or holds ``` (file structure injection).
- A re-proposal of the same proposed sprint, and its default priority.
- An existing sprint file with a missing or bad Status, given to `POST /api/sprint`.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (main symbols checked: `groupChatProj`, `ledgerState`, `CONDUCTOR_IO`, `writeIfUnchanged`, `noteRecover`, `addEvents`, `notifyMac`, `watchProject` step 6, `watchTick` group loop, `planFiles` sort, `buildChain`, `planStep`, `ticketKey`, `checklistHtml`, `renderChecklist`, `bindJumpCard`, the dashboard test `pick()` lines 3760/3794 and the stub at 3605, the docs headings at lines 378/429/465. The 3b/100001 symbols are not verified, because they are not on main, and Step 0 handles them. Open: the signature drift of `sprintTick`.)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; no whole-row `deepEqual` of chain rows in groups.test.mjs or watcher.test.mjs)
- [ ] Wiring & registration matches the code (the `sprintTick` signature; `planRows` missing in Step 4)
- [x] Scope stays inside the goal; no open decision is taken silently (D1 marked in both parents)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (local-only app; cross-site 403 covered; no tenant)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (the `sprintTick(g)` grep fails on correct code)

```
Update the plan at .plans/20261130-150001-conductor-sprints.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Rewrite the watcher test "The free slot goes to the sprint plan": the fake PIPE_SCRIPT exits 0, so the zzz launch is no longer counted as running at the next tick and aaa starts then. Drop "stays so for 3 ticks". Assert the order of the launch lines instead: the first line is --to-pr zzz.md, and aaa comes later. Keep "fails without slotOrder()". (evidence: apps/dashboard/test/watcher.test.mjs:82, apps/dashboard/server.mjs:832, apps/dashboard/watch.mjs:97-102, server.mjs:2769-2771)
2. Use one sprintTick signature everywhere: sprintTick(group, st). Fix the Wiring row (line 144), the Mirror line (line 107), and the How to verify grep (line 259; "sprintTick(g)" never matches "sprintTick(g, st)"). (evidence: plan lines 107, 144, 168, 259)

SHOULD FIX:
1. Step 4: add planRows next to ticketKey in the ./groups.mjs import. (evidence: plan line 165 vs line 139)
2. D6: leave out the sprint that is being replaced when you compute the default priority; assert "(priority 1)" on the replace in the e2e test.
3. D9: make the deadline checkpoint id include the deadline text ("deadline <deadlineText>"), so an edited deadline is a new checkpoint; update the tests.
4. D7: Confirm refuses a sprint with a checkpoint time in the past (or document the instant missed notification).
5. D10/sprintsState: give an error for an @project that is not a project of the group.
6. sprintText(): return bad <field> for a goal, cut, hold or item that starts with "## " or holds ```.
7. Step 5: take the stamp with CONDUCTOR_IO.stat(f) before the read (as addNote()). (evidence: apps/dashboard/conductor.mjs:241-242)
8. Step 6: name the 409 text for an existing file with a missing or bad Status.
9. Step 7/D9: say that the drop of ended entries runs only while the group has an active sprint, or do it before the early return.
10. "Missed, then reached" test: count the sprint-checkpoint events by id (the deadline checkpoint fires too).
11. Step 15: also change the parent entry 3c path to .plans/done/20261130-150001-conductor-sprints.md. (evidence: .plans/20261129-172836-conductor-parent.md:36)

ADD THESE EDGE CASES:
- Confirm after a checkpoint time has passed.
- A deadline moved later after a missed deadline.
- An @project that is not in the group.
- A goal, cut or hold value that starts with "## " or holds ```.
- A re-proposal of the same proposed sprint (its default priority).
- POST /api/sprint over an existing file with a missing or bad Status.

Do not change anything the validation did not flag.
```
