**Validation round:** 1

## Plan validation: 20261212-224014-po-blocking-questions.md

**Verdict:** NEEDS REWORK

The design holds up (D1 to D12 fit the code, the wiring is right, the commands are real and allowed). Four blocking gaps would still give a failing suite, wrong text posted to the PO, or a run that starts without the PO answer. Each fix is small and stays local to the plan.

### Blocking issues

- [Wiring / tests] The new cross-feature imports are missing from `KNOWN_USES`, so `npm test` fails. — `apps/dashboard/test/features.test.mjs:133-237`: every `.mjs` file that imports another feature's folder must be listed in `KNOWN_USES` (`assert.ok(KNOWN_USES[importer]?.includes(name), ...)` at :227). The existing sibling `features/conductor/watcher-dash-push.test.mjs` has its own line `['watcher']` at :175. The new `features/conductor/watcher-ask-po.test.mjs` imports `../watcher/watcher-helpers.mjs` (it uses `goRepo()`, `FAKE_GH`, `argsOf`, `ticks`), and it calls `parseMarker()` from `features/checklist/questions.mjs` (Tests, "Posts the questions"). `ask-po.mjs` needs `parseMarker` (D4) and `GITHUB_LOGIN_RE` (D5). Both are exported only by `features/checklist/questions.mjs:18,26`, and the plan does not say how `ask-po.mjs` gets them (neither name is in `ASK_PO_NEEDS`). — "Test (full)" in How to verify fails on `features/conductor/watcher-ask-po.test.mjs imports watcher` / `features/conductor/ask-po.mjs imports checklist`. — Fix: add `apps/dashboard/test/features.test.mjs` to Affected files and to a step: `'features/conductor/watcher-ask-po.test.mjs': ['watcher', 'checklist']` and `'features/conductor/ask-po.mjs': ['checklist']`, each with a reason comment. Or pass `parseMarker` and `GITHUB_LOGIN_RE` through `CTX` + `ASK_PO_NEEDS`. Say which, and update the Wiring table.

- [Discrepancy / wrong data] `poQuestions()` reuses `sectionBullets()`, which cuts each bullet to 300 characters, so a long PO question goes to GitHub with a cut option. — `apps/dashboard/features/conductor/conductor.mjs:44` (`BULLET_MAX = 300`) and `:453` (`.slice(0, BULLET_MAX)`). D2 and step 1 define `poQuestions(text)` as `sectionBullets(text, 'Questions for the PO')...`. A bullet with What + Why + A + B is often longer than 300 characters (the Goal example is about 190). The cut falls inside the last option, for example `B: date, number, amo`. `parsePoQuestion()` accepts it (the option is not empty), and `ask-po` posts the cut text as the PO's option B. That is wrong data in the question the PO answers. — Fix: give `poQuestions()` the full bullet text (for example an optional `max` parameter of `sectionBullets()`, default 300, and 2000 for the PO section). Have `ask-po` refuse a bullet at that limit with `409 question for the PO too long: <k>`. Add a unit case: a 400-character bullet keeps its last option whole.

- [Edge case / wrong work] The Waits-for start can launch the plan from origin while origin still holds the unanswered PO question. — `apps/dashboard/features/watcher/watcher.mjs:206-231`: `notNow()` reads the local file in the main checkout (:211), and the Waits-for branch (:221-225) never compares it with origin. The run's worktree is made from `origin/<base>` (`features/conductor/dash-push.mjs:78`: "the launcher reads only that folder on origin/<base>"). Here is the D9 flow: the lead removes the Q bullet in the main checkout. The watcher tick sees no PO bullet, and the Waits-for conditions are met, so it starts the run. The conductor's `dash push` comes only after the lead's READY report. So the run gets the plan with `## Questions for the PO` still open and no `- **PO (...)**` decision, and the implementer guesses product behavior. The parent forbids this ("Plans never guess product behavior", owner Q2). The go branch is safe, because `goSame()` pins the pushed blob (:200-204, :218). — Fix: in the Waits-for path, hold the plan while origin's copy still has PO questions, or while the local plan blob differs from `origin/<base>`. Check it in an async pre-check like `goCheck()` (for example `gitRaw(root, ['cat-file', 'blob', 'refs/remotes/origin/<base>:<rel>'])` → `poQuestions()`), and read the result in `notNow()`. Add a test: the local bullet is removed, origin still has it → no start; after the push → one start.

- [Scope / parent contradiction] The plan contradicts the 4c-2 line of its parent plan on the push and on the same-ticket plans. — `.plans/20261123-100855-orchestrator-parent.md:105` says "`dash push` and `dash launch` hold only that plan (and the plans of the same ticket) until the answer". The plan's D6 says `dash push` accepts the plan and "Other plans, also plans of the same ticket, are not held". It adds a test that `dash push` exits 0 (Tests, watcher-dash-launch). The same parent line also says "the hold is per plan (D6)", so the line contradicts itself. That line is the uncommitted working-tree edit of the planning session (`git diff` shows it). It also still says "Open decisions:" for two decisions that it marks as taken. — The plan must not contradict its parent. — Fix: the planning session (not the run) corrects the parent's 4c-2 line to the plan's D6, in words like "`dash launch` and the watcher hold only that plan; `dash push` accepts it; other plans of the same ticket go on". It also turns "Open decisions: …" into "Decided: …". Or, if the owner wants the parent's wording, change D6 and the tests to match it.

### Non-blocking concerns

- [Edge case] `notifyMac()` throws in a request handler when the server lost the watcher lock. — `features/watcher/watcher-notify.mjs:161-165` calls `fence()`, which throws `LOST_LOCK` (:32). The owner check uses `ownsWatcher()` (`features/conductor/routes.mjs:26`), which is a separate read. A throw after a create gives a 500, the other questions are not posted, and the `posted` list is lost. — Wrap the D7 notification in `try { … } catch {}`, so the create result is always returned.
- [Edge case] A missed `po-answer` event leaves the plan held forever, and no rule finds it again. — `features/checklist/questions.mjs:229,248`: an event comes only for a ticket that was in the old `tickets` list, so an answer given before the first read of that ticket gives no event. A conductor session can also miss or compact an event. — Have `dash ask-po` show the state of an existing question (`exists: q1 <url> (answered B by ana-po)` from the 4b sub-issue read), so the conductor can run it again to recover. At least say this in the conductor rule and in docs.
- [Edge case] Old `gh` with no `--parent`. 4b D5 has a fallback for it; this plan gives `q1 not posted: unknown flag: --parent`. That is safe (no duplicate), but name the cause in the refusal ("gh is too old for sub-issues: update gh") and in docs.
- [Edge case] An issue that was created but not linked as a sub-issue (4b names `sub-issue not linked`) is not found by `listSubIssues()`, so a second `ask-po` creates it again. Name this in Harness constraints or in the Open items check.
- [Tests] The go-branch check of step 7 cannot fail in the planned test. Adding a PO bullet after the go changes the blob, so `goSeen !== rec.blob` already holds the plan (`watcher.mjs:218`). "It does not start" passes without the new check. Only the `held` text of `goList()` proves step 6. Say so, or drop the "does not start" claim for this case.
- [Tests] There is no case for `NOT_OWNER` (a dashboard that does not own the conductors) and no case for the busy set (a second `ask-po` of the same plan while the first runs). `watcher-dash-push.test.mjs` is the model for the owner case.
- [Contracts] The marker writes `kind=blocking` by hand. `QUESTION_KINDS` (`features/checklist/questions.mjs:10`) is the source. Once that module is imported (first blocking item), take the value from it.
- [Discrepancy] Step 9: the header line says `a module (args)`, but the call passes `({ a, f, read, fail })`. Make them the same.
- [Size] `watcher-helpers.mjs` has 790 lines (`wc -l`). With 4b's about 7 lines and these 2, it ends at about 799. That fits "about 800", but leaves no room; say that the next helper splits it.
- [Template] The Goal says "blocks only its ticket", but D6 holds per plan. The Context paragraph explains this, but the parent's owner input (:113 "only that ticket waits") reads as a ticket-level rule. Keep the reasoning in D6. It is an interpretation, and the parent fix above should record it as decided.

### Edge cases the plan should address

- A PO bullet longer than 300 characters. The cut changes the posted option text (blocking 2).
- The lead removed the bullet locally, and origin still has it. A Waits-for start takes the old plan (blocking 3).
- The PO answers before the watcher's first read of the ticket. No event comes, and the plan is held with no recovery.
- The watcher lock is lost between the create and the notification. That gives a 500, and the posted list is lost.
- Two `dash ask-po` calls for the same plan at the same time (busy set). No test.
- Old `gh` with no `--parent`, and an issue that was created but not linked.
- A ticket comment `1B` on the parent ticket when the blocking `<slug>-blocking-q1` and a later finish-step `<slug>-q1` both have n=1. The 4a comment reader matches by n (`questions.mjs:173`). Short-lived, but name it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (dash-push.mjs, index.mjs, `ownerQuestions`, `sectionBullets`, `conductorLaunch`, `goList`, `notNow`, `FAKE_GH`, `ticketKey`, `parseTickets`, `GITHUB_LOGIN_RE`, `parseMarker`, the line counts 713 and 790; the 4b and 4c-1 symbols are taken from those plans)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `test/features.test.mjs` `KNOWN_USES` is missing
- [ ] Wiring & registration matches the code: the `parseMarker` / `GITHUB_LOGIN_RE` source of `ask-po.mjs` is not wired
- [ ] Scope stays inside the goal; no open decision is taken silently: it contradicts the parent's 4c-2 line on push and same-ticket plans
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope: there is no NOT_OWNER and no busy-set case
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (minor: the `kind=blocking` literal)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; no deny rule matches; no test runner outside the test line)

```
Update the plan at .plans/20261212-224014-po-blocking-questions.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add apps/dashboard/test/features.test.mjs to Affected files and to a step: add KNOWN_USES entries 'features/conductor/watcher-ask-po.test.mjs': ['watcher', 'checklist'] and 'features/conductor/ask-po.mjs': ['checklist'] (each with a reason comment), or pass parseMarker and GITHUB_LOGIN_RE through CTX and ASK_PO_NEEDS instead. State which, and update the Wiring table (evidence: apps/dashboard/test/features.test.mjs:133-237, :175; apps/dashboard/features/checklist/questions.mjs:18,26).
2. Stop poQuestions() from cutting a bullet to 300 characters: give the PO section the full bullet (for example an optional max of sectionBullets(), 2000 for this section), refuse a bullet at the limit with 409 question for the PO too long: <k>, and add a unit case where a 400-character bullet keeps its last option whole (evidence: apps/dashboard/features/conductor/conductor.mjs:44, :453).
3. Hold a Waits-for plan while origin/<base> still has PO questions (or while the local plan blob differs from origin/<base>): an async pre-check like goCheck() whose result notNow() reads. Add a server test: local bullet removed, origin still has it -> no start; after dash push -> one start (evidence: apps/dashboard/features/watcher/watcher.mjs:200-231; apps/dashboard/features/conductor/dash-push.mjs:78).
4. Make the plan and the parent's 4c-2 line agree: the planning session corrects .plans/20261123-100855-orchestrator-parent.md:105 to D6 (dash launch and the watcher hold only that plan; dash push accepts it; other plans of the same ticket go on) and changes its "Open decisions:" to decided. Or change D6 and its tests to the parent's wording (evidence: .plans/20261123-100855-orchestrator-parent.md:105).

SHOULD FIX:
1. Wrap the D7 notifyMac() call in try/catch, so a lost watcher lock after a create never turns the answer into a 500 (evidence: apps/dashboard/features/watcher/watcher-notify.mjs:32, :161-165).
2. Let dash ask-po print the state of an existing question (exists: q1 <url> (answered B by <login>)), so the conductor can recover a missed po-answer event, and name this in the conductor rule and docs (evidence: apps/dashboard/features/checklist/questions.mjs:229, :248).
3. Give the old-gh failure (unknown flag: --parent) a clear refusal text, and name the case of an issue that was created but not linked in Harness constraints.
4. Add tests for NOT_OWNER and for a second ask-po of the same plan while the first runs (the busy set).
5. Say that the go-branch "does not start" case cannot fail without step 7 (the blob check already holds it), or drop that claim (evidence: apps/dashboard/features/watcher/watcher.mjs:218).
6. Make the step 9 header line match the call signature ({ a, f, read, fail }).
7. Take the kind value from QUESTION_KINDS, not a hand-written 'blocking' (evidence: apps/dashboard/features/checklist/questions.mjs:10).

ADD THESE EDGE CASES:
- A PO bullet longer than 300 characters.
- Local bullet removed while origin still has it (Waits-for start).
- The PO answers before the watcher's first read of the ticket: no event, and the plan stays held.
- The watcher lock is lost between the create and the notification.
- Two concurrent dash ask-po calls for one plan.
- Old gh with no --parent; an issue that was created but not linked.
- A ticket comment 1B when <slug>-blocking-q1 and a later <slug>-q1 both have n=1.

Do not change anything the validation did not flag.
```
