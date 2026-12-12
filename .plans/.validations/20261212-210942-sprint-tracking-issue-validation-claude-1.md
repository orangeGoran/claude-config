**Validation round:** 1

## Plan validation: 20261212-210942-sprint-tracking-issue.md

**Verdict:** APPROVE WITH CHANGES

All named symbols, files, CTX keys and test helpers exist as the plan says. The plan has three blocking gaps. A paused sprint gets no issue and no body edit when no other sprint is active. `anyOpen()` cannot know a sprint's status with the inputs that step 5 gives it. And the body can be built from PR and question caches that are not loaded yet (for example after a restart), which puts wrong data on the PO's issue.

### Blocking issues

- [Discrepancy / wrong data] D6 says a sprint gets its issue when it is "active or paused", and a paused sprint's body is edited. But the watcher builds `st` only when `needsState()` is true. Step 6 defines `needsState` as `activeSprints(group, cache).length > 0 || issues.anyOpen(group)`. `activeSprints` keeps only `status === 'active'` (routes.mjs:104), and `anyOpen` covers only ended sprints (plan step 5, line 127). Step 5 runs the sync only when `st` is set. Result: a group whose only live sprint is paused gets no create. Worse, the active → paused change itself is never written: at the next tick no sprint is active, so `st` is null and the issue keeps saying `active`. — evidence: features/watcher/watcher.mjs:417-419, features/sprints/routes.mjs:104, plan lines 37, 127, 128, 133 — The issue shows the wrong status, and D6 is broken. — Fix: make `needsState(group, cache)` true when a sprint with no errors is `active` or `paused`, or when it is `ended` and its record has a number and `closed: false`. Add a watcher test "Pause is written": the only sprint goes active → paused, one PATCH follows, and the header says `paused`.

- [Signature] `anyOpen(group)` has to read "its sprint file says `ended`" (plan line 127). But `sprintIssueSync(ctx, { dir, savedOf, marksOf })` (step 5) gets no sprint loader, and `needsState` calls `issues.anyOpen(group)` with no list (step 6). The Mirror bullet gives yet another signature: `sprintIssueSync(ctx, { load, file })` (plan line 64). As written, `anyOpen` can see only the record file, not the sprint status. — evidence: plan lines 64, 124, 127, 133; routes.mjs:97-102 (`sprintsOnce` is local to `sprintsRoutes`) — It would not work as specified, and two signatures disagree. — Fix: use one signature everywhere. Either give the list (`anyOpen(group, list)` with `sprintsOnce(group, cache)` from `needsState`), or pass `load: sprintsOnce` in the options. Fix the Mirror bullet to match step 5.

- [Hard rule: apps/dashboard/AGENTS.md:35 (a watcher step does not act on cached values that are not known yet)] The block is built from `planRows()` of `fullState()`. Each plan's `pr` there comes from `prsFor()`, which gives `{}` when the PR list was never read or the read failed (routes/gh-lists.mjs:85-88). The questions come from `questionsState()`, which reads the in-memory `questionLists` cache: after a restart that cache is empty, and the watcher fills it a few tickets per tick (watcher.mjs:362-364, `QUESTION_TICK_READS`). So after each restart, or while a PR read fails, the rendered block loses PRs, changes ticket states (`needs-you` → `planned`) and drops the answered questions. It gets a new hash and is PATCHed. When the caches fill, it is PATCHed back. The PO sees wrong data and a noisy issue history. — evidence: routes/gh-lists.mjs:85-88, 185-189; features/watcher/watcher.mjs:362-376; core/groups.mjs:124-126 — Wrong data goes to GitHub, against the dashboard rule. — Fix: skip the edit or the create of a sprint at this tick (keep the record and the hash, no GitHub call) while (a) a group project has no good PR read (`prError` set in its state project, or no `prLists[root].at`), or (b) a ticket of the sprint's plans has no question cache yet. To check (b), use `questionsFor()` `at === 0`, or add `questionLists` to `SPRINTS_NEEDS`. Add a watcher test: after `restartMain()` with an existing record, the first tick makes no PATCH until the question read is done.

### Non-blocking concerns

- [Tests that cannot fail] The test "A GitHub failure does not stop the conductor delivery" passes even without the new try/catch. `watchTick()` already wraps `sprints.tick()` in its own try/catch before it calls `conductor.conductorDeliver(g)` (watcher.mjs:422-425). Also, `ctx.gh()` never throws: it resolves `{ ok: false }` (gh-lists.mjs:16-24). — Suggestion: replace this test with one that can fail. For example, `fail-patch` together with a reached checkpoint: the `sprint-checkpoint` event still goes out at that tick, which proves that the checkpoint part runs before the sync. Or name the exact conductor helper the test uses; the current text, "the conductor helpers' delivery check", names no helper.
- [Test coverage of the needs list] The test "SPRINTS_NEEDS is complete" reads only `routes.mjs` and `sprint-branch.mjs` (`SRC + BRANCH_SRC`, routes-sprints.test.mjs:97). The import test reads only `routes.mjs` (line 104). The new `issue-sync.mjs` reads `ctx.gh`, `ctx.ghProblem`, `ctx.questionsState`, `ctx.fence`, `ctx.groupProjects`, `ctx.ledgerNow` and `ctx.STALE_RUN_MS`, and imports modules. — Suggestion: add `issue-sync.mjs` and `sprint-issue.mjs` to both checks in step 6, as was done for `sprint-branch.mjs`.
- [Gone issue loops a GET] The edit path skips only when "the hash is equal and the record has no error" (plan line 130). After `error: 'the sprint issue is gone'`, every later tick therefore does a GET again and gets 404 again. The test checks only for "no POST". — Suggestion: save `gone: true` (or check the error text) and skip the sprint for good. Assert that no GET of issue 1 happens at the next tick either.
- [Ended sprint loses its checkpoint times] `sprintTick()` deletes the saved checkpoint state of an ended sprint (routes.mjs:514) before step 6 runs the sync. So `savedOf(group)[name]` is gone when the last body is built: `reachedAt` is lost, and a checkpoint can show as `missed` in the last body. — Suggestion: build the ended sprint's view from the state that was read before the drop (pass `saved` from the checkpoint step), or say that this is accepted.
- [Wiring detail] `issueRepo(sprint, projects)` says `projects` are `{ name, issuesUrl }`. But the gh cwd needs `root` (`execFile(..., { cwd: proj.root })`, gh-lists.mjs:19). — Suggestion: say that `projects` are the state projects of `ctx.groupProjects(group, st)` (they have `root`, `issuesUrl` and `name`; routes/project-state.mjs:30-36).
- [Question states] `questionsState()` items can also be `unclear` or `info` (questions.mjs:190). D7 has only Open and Answered sections. — Suggestion: say where `unclear` goes (it needs the PO, so Open questions) and that `info` is left out.
- [Reuse window] D3 scans the 100 newest issues, and the issues endpoint also returns PRs, which the jq then drops. In a busy repo, a sprint issue that is older than 100 issues and PRs is not found after a lost record, and a second issue is made. — Suggestion: name this limit in the doc subsection, or scan 2 pages, as `listPrs` does.
- [Read-modify-write window] A person's body edit between the GET and the PATCH is lost. This is the same window as the PR task edit (features/pr/routes.mjs:345-353). — Suggestion: name it in the Harness constraints or the docs.
- [Browser test command] The allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`. "With a throwaway HOME" works only when `HOME=…` comes after `DASH_PORT=…` in the command. — Suggestion: write the exact command: `DASH_PORT=<port> HOME=<tmp> DASH_NO_OPEN=1 node apps/dashboard/server.mjs`.
- [Side effect on other sprint tests] Once this lands, each active sprint in the existing watcher tests whose group has a GitHub remote also gets issue calls in its `calls.log`. watcher-tickets.test.mjs:157 and :198 assert that the log has no `/issues?`. Those projects have no sprints today, so they are safe. — Suggestion: the full suite in How to verify covers this. Keep test repo names unique.
- [Parent plan wording] The parent plan item 3h-1 says "one issue per active sprint" (conductor-parent.md:55). D6 adds paused sprints. This does not contradict the parent; it is a wider reading. It is fine once the first blocking item is fixed.

### Edge cases the plan should address

- A paused sprint is the only live sprint in the group. It needs a create, and the status edit. See blocking item 1.
- The first ticks after a restart: the PR and question caches are empty. See blocking item 3.
- A gone issue (404/410) on every later tick: no repeated GET.
- Two sprints in one group that are active at the same time and pick the same repo: their markers differ by name. A unit test for `findMarked()` with two sprint markers in one list already covers the prefix case. Add one watcher run where both sprints get their own issue.
- An ended sprint that never got an issue (it ended before the first tick): no create, no error. The plan implies this; one assertion would prove it.
- The sprint file gets errors after the create: no edit, and the record stays (D6). Add one assertion.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Checked: `gh`, `ghProblem`, `questionsState` and `LOST_LOCK` are in `CTX` (server.mjs:504-512). `ctx.gh(proj, args, input)` is at gh-lists.mjs:16. `sprintTick`, `loadSprintState`, `loadSprintDone` and `sprintsOnce` are in routes.mjs. `FAKE_GH`, `writeSprint`, `tickServer`, `gitRemote`, `poComment`, `poReply`, `setPrs`, `settle` and `tick` are in watcher-helpers.mjs. routes.mjs has 581 lines; watcher-helpers.mjs has 790 lines and gets shorter after the move. `ck-sp-dl` is at sprints.js:527. `parseRef` and `repoOf` are exported.
- [ ] Reference implementation mirrored, deviations justified. The Mirror signature `{ load, file }` does not match step 5.
- [x] Breaking changes for changed symbols listed (consumer search done). The new `issue` key breaks no `deepEqual` on sprint items. dashboard-route-modules.test.mjs:46 still finds `sprints.active(` (watcher.mjs:234).
- [ ] Wiring & registration matches the code. The `needsState` and `anyOpen` inputs are incomplete.
- [x] Scope stays inside the goal; no open decision is taken silently. The 3h-2 decisions stay in the parent plan.
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint. No new endpoint. `GET /api/ledger` gets one field, and the tests read it.
- [x] Restart after dashboard changes respected. It is listed under Open items for after the merge.
- [x] No npm dependencies respected (`node:crypto`, the `gh` CLI).
- [x] Public repo: no private data respected (`example/acme-api`, `ana-po`).
- [x] Global rules affect every project respected. No change to CLAUDE.md or `skills/`.
- [x] Never stop processes by name respected (`stopServer` by PID).
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected.
- [x] Contracts respected. No shared contract source exists.
- [x] "How to verify" commands are real and can fail, and each has an allow rule. `Bash(node .claude/scripts/check-slot.mjs *)` (settings.json:38, RUN_EXTRA_ALLOW) and `Bash(grep *)` (settings.json:25) cover them, and no deny rule matches. One test cannot fail; see Non-blocking concerns.

```
Update the plan at .plans/20261212-210942-sprint-tracking-issue.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make needsState(group, cache) true when a sprint with no errors is active or paused, or when it is ended and its record has a number and closed: false. The watcher builds st only through needsState, so a paused-only group today gets no create, and the active-to-paused status change is never written. Add a watcher test "Pause is written": the only sprint goes active to paused, one PATCH follows, and the header says paused. (evidence: apps/dashboard/features/watcher/watcher.mjs:417-419, apps/dashboard/features/sprints/routes.mjs:104, plan D6 and steps 5-6)
2. Give anyOpen (or the whole sync) the sprint list, so that it can see which sprints are ended. Use either anyOpen(group, list) with sprintsOnce(group, cache) from needsState, or a load option. Use the same sprintIssueSync signature in Reference implementation "Mirror" and in step 5 (today one says { load, file } and the other says { dir, savedOf, marksOf }). (evidence: plan lines 64, 124, 127, 133; routes.mjs:97-102)
3. Do not create or edit the issue from caches that are not loaded yet. Skip the sprint at this tick (keep the record and the hash, no gh call) while a group project has no good PR read (prError set, or no prLists[root].at), or while a ticket of the sprint's plans has no question cache yet (questionsFor at === 0, or add questionLists to SPRINTS_NEEDS). Add a watcher test: after restartMain() with an existing record, no PATCH happens until the question read is done. (evidence: apps/dashboard/AGENTS.md:35; routes/gh-lists.mjs:85-88, 185-189; features/watcher/watcher.mjs:362-376)

SHOULD FIX:
1. Replace the "GitHub failure does not stop the conductor delivery" test with one that can fail: watchTick already isolates sprints.tick (watcher.mjs:422-425), and ctx.gh never throws. For example: fail-patch together with a reached checkpoint, and the sprint-checkpoint event still goes out at that tick. (evidence: watcher.mjs:422-425, gh-lists.mjs:16-24)
2. In step 6, extend "SPRINTS_NEEDS is complete" and the import test in routes-sprints.test.mjs to read issue-sync.mjs and sprint-issue.mjs too. (evidence: routes-sprints.test.mjs:97, :104)
3. After "the sprint issue is gone", never call GitHub again for that sprint: save gone: true or check the error. Assert that no GET of issue 1 happens at the next tick. (evidence: plan line 130)
4. Build the last body of an ended sprint from the checkpoint state that was read before sprintTick drops it, or say that this is accepted. (evidence: routes.mjs:514)
5. Say that issueRepo gets the state projects of ctx.groupProjects(group, st), which have root for the gh cwd. (evidence: gh-lists.mjs:19, routes/project-state.mjs:30-36)
6. Say where unclear questions go (Open questions) and that info items are left out. (evidence: features/checklist/questions.mjs:190)
7. Write the exact browser test start command, with DASH_PORT first, so that the allow rule Bash(DASH_PORT=* node apps/dashboard/server.mjs*) matches it. (evidence: .claude/scripts/auto-pipeline.sh:81)

ADD THESE EDGE CASES:
- A paused sprint is the only live sprint in the group (create, and the status edit).
- The first ticks after a dashboard restart (empty PR and question caches).
- A gone issue on later ticks: no repeated GET.
- Two active sprints in one group that pick the same repo: each gets its own issue.
- A sprint that ended before its first tick: no create, no error.
- A sprint file that gets errors after the create: no edit, and the record stays.
- D3 limit: an issue older than the 100 newest issues and PRs is not found after a lost record (document it, or scan 2 pages).

Do not change anything the validation did not flag.
```
