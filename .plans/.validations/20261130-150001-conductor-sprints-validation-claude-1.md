**Validation round:** 1

## Plan validation: 20261130-150001-conductor-sprints.md

**Verdict:** NEEDS REWORK

Scope note: the 3b symbols (`conductorLaunch`, `conductorAsk`, `leadChatProj`, `GO_CONDITION`, `ownerQuestions`, `ownerDecisions`, `leadIntroText`, `dash launch/ask/rounds`, `checklistHtml(d, ckChat)`, async `conductorState`) and the 100001 symbol `laneHold` are not on main, as expected. Step 0 checks them. All other names I checked exist as stated: `listPlans()` (server.mjs:576), `LEDGER_DIR`/`ledgerFile`/`saveConductor`/`CONDUCTOR_IO` (server.mjs:1434-1469), `ledgerState()` (1501), `ledgerOpen()` (1595), `ledgerNote()` (1620), `groupChatProj()` (1639), `WATCH_LIMIT` (2316), `holdsLock()`/`fence()`/`LOST_LOCK` (2341-2348), `addEvents()` (2406), `notifyMac()` (2450), `watchProject()` step 6 (2767-2799), `watchTick()` group loop (2875-2878), `/api/events` (4565), `/api/ledger` GET (4581), the POST block with `/api/ledger/note` before `CHAT_POSTS` (4703-4708), `ticketKey(t, issuesUrl, project)` (groups.mjs:56), `buildChain()` (groups.mjs:136), `writeIfUnchanged()`/`noteRecover()` (conductor.mjs:207, 231), `headings` (conductor.mjs:169), dash.mjs `COMMANDS` (dash.mjs:114), app.js `CK_CHIP` (6010), `jumpCardHtml` (6078), `bindJumpCard` (6121), `checklistHtml` (6145), `renderChecklist` (6257), the two `checklistHtml` page tests (dashboard.test.mjs:3753, 3781), `changelog-validate.mjs` (changelog.d/AGENTS.md:8), the settings allow rule `Bash(node apps/dashboard/dash.mjs *)` (.claude/settings.json:32).

### Blocking issues

- [Discrepancy / wrong data] A merged sprint ticket is almost never "done": its plan is archived, and the chain drops a ticket whose plans are all archived. — groups.mjs:133-134 and 163-164 ("An archived plan goes only into tickets that also have an active plan"); docs/plans-dashboard.md:441 ("a ticket leaves the checklist when all its plans are archived"); server.mjs:2677-2681 (the watcher pulls the main checkout in step 1 of the same tick that sees the merge, so the plan file is already in `.plans/done/` when `sprintTick()` runs after the projects); AGENTS.md Workflow (the pipeline moves the plan to `.plans/done/` in the PR). D10 says "A ticket with no plan is not done", so after a real merge and pull the ticket vanishes from `chain.tickets`, the checkpoint is never reached, and the watcher sends `sprint-checkpoint-missed` instead. Goal example step 7 cannot happen. The e2e test "Propose, confirm, checkpoint reached" (`world()` repos are plain folders: conductor.test.mjs:468-477, no pull moves the plan) keeps the plan active, so the test passes while the real flow fails. — Fix: let `sprintView()` resolve sprint tickets against all plan rows, archived included (for example a second lookup built from the `listPlans()` rows of the group with `archived: true`, or a `buildChain` option that keeps archived-only tickets for sprint use), and decide which archived plans count (only plans whose `Sprint:` line names this sprint, so an old plan of #41 from an earlier sprint does not make #41 done at once). Add a test where the only plan of the ticket is in `.plans/done/` with a merged PR (unit test of `sprintView()` with an archived-only row, and one e2e case that moves the plan file to `.plans/done/` after the merge).

- [Discrepancy / wrong data] The Goal's own cross-repo example gives a sprint error, not a done ticket. — groups.mjs:56-62 (`ticketKey()`: a bare `#41` in `acme-web` becomes `example/acme-web#41` with an issues URL, else `acme-web#41`); plan Goal step 5 (the conductor asks both leads for `- **Tickets**: #41`) and D10 (a bare `#41` that matches two chain keys is an error; `@acme-web` needs a row of `acme-web` under the same chain key). With the request of step 5, the `acme-api` plan has key `example/acme-api#41` and the `acme-web` plan has key `acme-web#41` (or `example/acme-web#41`): two keys end in `#41`, so the sprint shows "#41 matches two tickets", the ticket is never done, and the `@acme-web` rule can never be true. — Fix: make the request and the intro rule say that a plan in another repo writes the full ref (`- **Tickets**: example/acme-api#41`), have `propose-sprint`/`parseSprint` store or require `owner/repo#n` for a ticket with `@project`s (or resolve a bare `#n` through the issues URL of its first `@project`), and correct Goal step 5. Add a test with two plans in two repos for one cross-repo ticket.

- [Breaking change not listed] The `renderChecklist` page test will throw after Step 12. — dashboard.test.mjs:3604-3605 stubs `checklistHtml` and `bindJumpCard` and picks the real `renderChecklist` (3617); Step 12 makes `renderChecklist()` call `bindSprintBox(body, pick)` after `bindJumpCard(body)` (app.js:6318). With no stub, `bindSprintBox` is a ReferenceError inside the test's `new Function`. The Breaking changes section lists only the two `checklistHtml` tests. — Fix: list this test in Breaking changes and add `const bindSprintBox = () => {};` next to the `bindJumpCard` stub in Step 12.

### Non-blocking concerns

- [Edge case / dedupe] `sprintTick()` drops the saved state of every sprint that is not in `activeSprints()`, and `activeSprints()` excludes an active sprint with parse errors (Step 5, Step 7). An owner edit in VS Code that briefly leaves an error (a typo, a half-saved file) wipes `reached`/`missed`; after the fix, every reached checkpoint notifies again. That breaks "one notification per checkpoint" (Goal). — Drop only the entries of sprints whose file is gone or whose status is `ended`; keep the state of an active sprint with errors.
- [Edge case] An active sprint with errors also leaves the slot order and makes Step 9 answer `the plan's sprint s1 is active` (the `<status|missing>` text), which reads as a contradiction. — Give a separate text, for example `the plan's sprint s1 has errors: <first error>`.
- [Signature] Step 5 defines `sprintsState(group, chain, plansByName)` but calls `sprintsState(group, chain)`; `plansByName` is never defined. — Drop the third parameter or say where it comes from (it is likely needed for the archived fix above).
- [Wiring] `GET /api/sprint` is placed in the GET routes "after /api/ledger"; the `/api/ledger` route checks `req.method === 'GET'` (server.mjs:4581). Without that check, `POST /api/sprint` would hit the GET handler first. — Say `url.pathname === '/api/sprint' && req.method === 'GET'`.
- [Recovery] `writeIfUnchanged()` moves the file to `<f>.note-old` during a write (conductor.mjs:213-217); `ledgerState()` calls `noteRecover()` before each read (server.mjs:1532). `loadSprints()` lists only `*.md`, so a crash mid-write hides the sprint until someone renames the file. — Call `noteRecover(CONDUCTOR_IO, f)` for each `<name>.md.note-old` in the folder before the read.
- [Group case] Step 6 sends `group` "through `groupChatProj()`" with no lower-case step; every group route lower-cases first (server.mjs:4680, 4692, 4704). — Add `String(b.group || '').toLowerCase()` to the three sprint POST routes and `GET /api/sprint`.
- [Parent update] Step 15 says "entry 3c: add '(built)' after its plan path", but the 3c entry of the parent has no plan path (.plans/20261129-172836-conductor-parent.md:36). — Add the plan path `.plans/done/20261130-150001-conductor-sprints.md` and "(built)", and remove the 3c open decision of line 42 (D1 takes it) and the orchestrator open decision (.plans/20261123-100855-orchestrator-parent.md:124) or mark them decided.
- [Sibling plans] `.plans/20261130-130003-po-questions.md` also changes `watchProject()` (its step 6 replaces the `plans` line and adds step 2b) and `eventLine()` (`po-answer`) and the `eventLine` unit test. The Breaking changes list names only `ledgerState()`, `checklistHtml()` and the event table for it. — Add these overlaps.
- [Estimate] D15 sets the intro bound to 5,000 with no measure. 3b keeps its intro "below 4,000"; this plan adds roughly 1,000 characters (the `propose-sprint` line with all flags and five rules). If 3b ends near 4,000, the new test fails. — Tell Step 0 to measure the 3b intro length with the 30-project case and write it in the Timeline; set the bound from that measure (and keep batch room ≥ 13,000).
- [Format ambiguity] D3 writes the checkpoint bullet as `- [<YYYY-MM-DD HH:MM>] <ref>…`; Step 2 says the time is optional. The brackets can read as literal `[` `]`. — Write the form without brackets and say "the time is optional" in words, with one example line.
- [Cost] `sprintTick()` builds the full state (`buildStateBody()`) once per group with an active sprint per tick. With the default cache this can be a full rebuild each tick. — Note it, or reuse one state build for all groups of the tick.

### Edge cases the plan should address

- A proposed sprint whose deadline or a checkpoint time has passed before the owner clicks Confirm — the next tick sends `missed` at once; Confirm could refuse a passed deadline (409) or the box could warn.
- A checkpoint time after the deadline, or in the past at proposal time — `POST /api/sprint` checks only the deadline.
- An active sprint with `Everything else: waits` whose deadline was missed stays active until the owner clicks End, and blocks every conductor launch outside the sprint — say so in the intro/docs, or let the missed deadline lift the "waits" rule.
- More than 50 sprint files (many proposals): an older active sprint drops out of `loadSprints()` (newest first, at most 50) and loses its slots silently — read active ones first, or count only proposed/ended against the cap.
- A sprint ticket that already has a merged, archived plan from an earlier sprint — must not count as done in the new sprint (see blocking 1).
- An archived plan whose `Sprint:` line names a deleted sprint gives a permanent `missing` entry in `others` — skip archived rows there.
- The same sprint name edited in VS Code from `active` back to `proposed` and confirmed again — the state was dropped, so reached checkpoints notify again (decide if that is wanted).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (3b/100001 symbols are expected missing; Step 0 checks them)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — the `renderChecklist` page test; po-questions overlap in `watchProject()`/`eventLine()`
- [x] Wiring & registration matches the code (declared, exported, imported, registered) — with the GET method check noted
- [x] Scope stays inside the goal; no open decision is taken silently (D1 takes the 3c open decision openly, with the owner's "decide by yourself"; 3d stays out)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no sign-in in this project; 403 cross-site covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — the "checkpoint reached" e2e test passes without a correct archived-plan path (blocking 1)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-150001-conductor-sprints.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make a sprint ticket count as done when its plans are archived. buildChain() drops a ticket whose plans are all in .plans/done/, and the watcher pulls the main checkout in the same tick as the merge, so today a merged ticket vanishes and the checkpoint is reported "missed". Change D10, Step 3 and Step 5: sprintView() resolves sprint tickets against all plan rows of the group, archived included, and counts only plans whose Sprint: line names this sprint (so an old plan of #41 does not make a new sprint's #41 done). Add a sprintView unit case with an archived-only row and an e2e case that moves the plan file to .plans/done/ after the merge. (evidence: apps/dashboard/groups.mjs:133-134, 163-164; docs/plans-dashboard.md:441; apps/dashboard/server.mjs:2677-2681; apps/dashboard/test/conductor.test.mjs:468-477)
2. Fix the cross-repo ticket example. A bare "#41" in the acme-web plan gives a different chain key from the acme-api plan, so D10 reports "#41 matches two tickets" and @acme-web can never be true. Make the conductor request and the intro rule ask for the full ref (- **Tickets**: example/acme-api#41) in a plan of another repo; make propose-sprint/parseSprint store or require owner/repo#n for a ticket with @projects (or resolve a bare #n through the issues URL of its first @project); correct Goal step 5; add a test with two plans in two repos for one ticket. (evidence: apps/dashboard/groups.mjs:56-62; plan Goal step 5, D10)
3. List the renderChecklist page test in Breaking changes and add "const bindSprintBox = () => {};" next to its bindJumpCard stub in Step 12; else it throws a ReferenceError. (evidence: apps/dashboard/test/dashboard.test.mjs:3604-3617; apps/dashboard/page/app.js:6318)

SHOULD FIX:
1. In sprintTick(), drop saved state only for sprints whose file is gone or whose status is ended; keep it for an active sprint with errors, so an edit typo does not repeat notifications. (evidence: plan Step 5 activeSprints(), Step 7)
2. Give Step 9 a separate 409 text for an active sprint with errors ("the plan's sprint <name> has errors: <first error>").
3. Fix the sprintsState signature: Step 5 defines (group, chain, plansByName) and calls (group, chain).
4. Route GET /api/sprint with req.method === 'GET', as /api/ledger does. (evidence: apps/dashboard/server.mjs:4581)
5. Call noteRecover(CONDUCTOR_IO, f) for sprint files before loadSprints() reads them. (evidence: apps/dashboard/conductor.mjs:213-233; apps/dashboard/server.mjs:1532)
6. Lower-case group in the sprint routes as the other group routes do. (evidence: apps/dashboard/server.mjs:4680, 4692, 4704)
7. Step 15: the parent's 3c entry has no plan path; add the path and "(built)", and mark the 3c open decision (parent line 42) and the orchestrator open decision (orchestrator parent line 124) as decided by D1. (evidence: .plans/20261129-172836-conductor-parent.md:36, 42; .plans/20261123-100855-orchestrator-parent.md:124)
8. Add the po-questions overlap in watchProject() (step 2b, the plans line) and eventLine() (po-answer) to Breaking changes. (evidence: .plans/20261130-130003-po-questions.md:186-187)
9. Let Step 0 measure 3b's intro length (30 projects, 200-char path) and set the D15 bound from that measure.
10. Write the checkpoint bullet form without brackets, with "the time is optional" in words and one example. (evidence: plan D3)
11. Note or reduce the per-group buildStateBody() call in sprintTick().

ADD THESE EDGE CASES:
- Confirm of a proposed sprint whose deadline or checkpoint already passed.
- A checkpoint time after the deadline, or in the past at proposal time.
- An active "everything else waits" sprint after a missed deadline blocks all other conductor launches until End.
- More than 50 sprint files: an older active sprint must not drop out of loadSprints().
- An archived plan of an earlier sprint for the same ticket must not make the new sprint's ticket done.
- An archived plan naming a deleted sprint must not give a permanent "missing" entry.
- A sprint edited from active back to proposed and confirmed again (state reset, repeat notifications).

Do not change anything the validation did not flag.
```
