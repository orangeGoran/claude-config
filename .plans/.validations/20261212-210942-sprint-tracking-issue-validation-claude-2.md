**Validation round:** 2

## Plan validation: 20261212-210942-sprint-tracking-issue.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes checked: F1 (needsState), F4 (fence before each write), F5/F7 (one signature), F6 (D10), F10 (fakeCtx and ISSUE_SRC), F11 (gone), F12 (sync before checkpointStep), F13 (`root`), F14, F15 are in the plan and match the code. F2/F3 (D3 search) are in the plan but have two gaps (B2, B3). D10 has one gap (B1).

### Blocking issues

- [Edge cases / D10] The question gate checks every ticket of `ticketsToRead()`, but the watcher reads only the first `QUESTION_TICKETS_MAX` (20) tickets of each project. — `features/watcher/watcher.mjs:82` (`ticketsToRead(...).slice(0, QUESTION_TICKETS_MAX)`), `routes/gh-lists.mjs:201-203` (`questionsState()` also slices), `server.mjs:327` (`QUESTION_TICKETS_MAX = 20`); plan step 5 `sync()` and D10 use `ctx.ticketsToRead(p.name, p.issuesUrl, p.plans, Date.now(), ctx.QUESTION_KEEP_MS)` with no slice. — A project with more than 20 tickets to read has keys that the watcher never reads, and `watcher.mjs:390` also deletes cache entries that no read list names. So `questionsKnown()` is never true, and the group never gets a sprint issue. Nothing shows the cause: `sync()` returns "with no change" and writes no record error. — Fix: slice the reads with `.slice(0, ctx.QUESTION_TICKETS_MAX)`, the same as the watcher and `questionsState()`. Add `QUESTION_TICKETS_MAX` to `SPRINTS_NEEDS`, to the step 6 key list, to the Wiring row and to `fakeCtx()`. It is a `CTX` key today (`server.mjs:504`). Add a unit case: 21 tickets with only the first 20 read gives true.

- [Edge cases / D3] `searchStart()` gets the record after this tick saved the pending record, so the start time is always "now minus 10 minutes". The plan does not say this, and it gives duplicate issues. — Plan step 5, create path: "save the pending record `{ repo, creating: <now ISO> }` when the record has no `creating` yet; … `since=<searchStart(record, …confirmed)>`". D3 says the start is "the pending record's `creating` time minus 10 minutes, else the … `sprint-confirmed` event minus 10 minutes". — The pending record is always written before the search. If `record` is the saved record, the confirm-time fallback is dead code. Example: the issue was made 3 days ago and its body has not changed for 2 hours, and then the record file is lost (deleted, or reset by hand after D11). The search reads only issues updated in the last 10 minutes, does not find the issue, and creates a second one. That is the "lost record" case that D3 says it handles. The watcher test "Reuse after a lost record" cannot catch this: it deletes the record right after the create (inside 10 minutes), and the fake gh does not filter by `since`. If instead `record` is the record before the save, the watcher tests take the no-`since` path, because `writeSprint()` writes the file by hand with no `sprint-confirmed` event (`watcher-helpers.mjs:756-762`; the event comes only from `sprintStatus()`, `routes.mjs:359-363`). The new fake branch matches only `/[?&]since=/`, so a no-`since` read `issues?state=all&per_page=100&page=1` falls into the triage branch (`watcher-helpers.mjs:68-70`). That branch prints `{"full":false,"items":[]}`, an object and not an array, so the search is incomplete and "Create on confirm" fails. — Fix: (a) say that `searchStart()` takes the record as read at the start of the tick (the `creating` of an earlier attempt). With no earlier `creating`, use the confirm time minus 10 minutes. With neither, read with no `since` (at most 10 pages). Better still, take the earlier of the two times. (b) Make the fake branch match `/issues\?state=all/` (with or without `since`), and keep it before the triage branch. (c) Make the fake filter rows by an `updated_at` field against `since`. Change "Reuse after a lost record" so that the issue's `updated_at` is older than 10 minutes and the sprint has a `sprint-confirmed` event (or no start time). Then the test fails when the start time is "now minus 10 minutes". (d) Add a `searchStart()` unit case: a record saved in this tick must not be the input.

- [Edge cases / D3] The marker search does not read the D2 repo when that repo is not a repo of the group. — Plan D2: "An `owner/repo#n` ticket gives that repo". Plan D3 and step 3 `groupRepos(projects)`: "each GitHub repo of the projects". Sprint tickets can name any `owner/repo#n` (`sprints.mjs:116-119` `parseRef`). `loadSprints()` checks only the `@project` words (`routes.mjs:51-55`). — Example: the first ticket is `example/acme-product#12` (an issues-only repo with no project in the group). After a `lost-create` (the issue was made but the answer was lost) or a lost record, the search reads only the group repos and never the repo that holds the issue. It finds nothing and creates a duplicate. — Fix: the search reads `groupRepos(projects)` plus the D2 repo (`issueRepo().repo`) when that repo is not in the list, each repo once. Add a unit case to `issue-sync.test.mjs`.

### Non-blocking concerns

- [Edge cases / D10] The gate covers the whole group, and it is silent. A ticket read that fails for a long time (an issue that was deleted or moved, a repo with no access) blocks the sprint issue for every sprint of the group, even when that ticket is not in the sprint. A project's PR list read that keeps failing does the same. Evidence: plan D10 and step 5 ("return with no change"). Suggestion: when the gate holds for more than a few ticks, save a record `error` such as `waiting for the GitHub reads of the group` (no GitHub call), so that the card tells the owner why. As an option, check only the reads of the sprint's own plans and tickets.
- [Signatures] `issueOf(group, name)` must give the D11 error "for every sprint that is active, paused or ended", but it gets no status. Also, `sprintsState()` would read `sprint-issue.json` once per sprint, and this happens on each `/api/state` build too (`routes/project-state.mjs:73`, `liveOnly`). Suggestion: `issueOf(group, name, status)`, or load the records once per `sprintsState()` call and pass them in.
- [Discrepancy / fake vs real gh] The "gone" check depends on the error text. Real `gh api` prints `gh: Not Found (HTTP 404)`; the plan's fake prints `HTTP 404: Not Found`. Suggestion: name the match in step 5 (for example `/\bHTTP 40[4]\b|\bHTTP 410\b/` on the raw `output`, before `ghProblem()`), so that both texts match.
- [Clarity] `searchDone(pages, start)`: the `start` parameter changes nothing ("with no `start`, also at most 10 pages" is the same rule). D3 has the same repeated clause ("a full 10th page … or no start time and more than 10 pages"). Remove the parameter or say what it changes.
- [Clarity] The edit path does not name its gh cwd project when the record's repo differs from `issueRepo()` (after a reorder, or after a search hit in another group repo). Say: the group project whose `repoOf(issuesUrl)` is the record's repo, else the first group project with a GitHub repo. The fake keeps its data per cwd folder (`watcher-helpers.mjs:48`), so the tests depend on this rule.
- [Clarity] `redact` in `issue-sync.mjs`: say that it is imported from `../../core/watch.mjs`, as `routes.mjs:18` does. `ctx.redact` is not in `SPRINTS_NEEDS`, and the "SPRINTS_NEEDS is complete" test (`routes-sprints.test.mjs:96-101`, with ISSUE_SRC) would fail.
- [Edge cases] Rate cost: an incomplete search runs again at each tick (up to 10 pages for each repo of the group, every 60 s). Suggestion: after an incomplete search, wait some ticks before the next try (for example 10), or search again only when the error text changes.
- [Edge cases] The last body of an ended sprint loses its saved checkpoint times when the sync cannot write on the tick of the End (D10 gate or a gh failure). The reason is that `checkpointStep()` deletes the state of an ended sprint on that same tick (`routes.mjs:514`). The retry shows `missed` from the clock and no `reachedAt`. This is acceptable, but write it down, or keep the state until the record has `closed: true`.
- [Docs] Step 11 says "after Checkpoints". The `## Checkpoints` at `docs/plans-dashboard.md:864` is inside the sprint-file example. The subsection is `### Checkpoints` at line 932, before `## Contracts jump` (line 950). Name line 932.
- [Scope / parent] The parent plan line for 3h-1 (`.plans/20261129-172836-conductor-parent.md:55`) says "per active sprint" and "Decisions D1 to D9". The plan now covers paused sprints and has D10 and D11. Update the parent line in the same push (context only, no contradiction).

### Edge cases the plan should address

- A sprint that ends while its record is still pending (a lost create answer, no `number`): the create path skips ended sprints, so a real issue made by the lost POST stays open forever. Run one search for an ended sprint with a pending record, and close what it finds.
- An ended sprint whose file has errors: `anyOpen()` stays true (the record has a number and is not closed), but `sync()` skips sprints with errors. So `needsState` builds the full state at every tick, with no end.
- Sprint name reuse: after an ended sprint's file is removed by hand and a new sprint of the same name is confirmed, the old `closed: true` record blocks the new issue. If the record is lost, the marker search takes the old closed issue.
- A group repo that the gh account cannot read (403): every search is incomplete, so the sprint never gets an issue. The error text on the card must name the repo.
- The record's repo has no project in the group any more (the project was removed): the edit path has no cwd project.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (all eight CTX keys at `server.mjs:504-512`; `prLists` and `questionLists` are getters; `ticketsToRead(project, issuesUrl, plans, now, keepMs)` at `features/checklist/questions.mjs:200`; `sprintTimes(group)` gives a Map of `{ confirmed, ended }` at `routes.mjs:197-212`; `groupProjects(group, st)` items are `fullState()` projects with `name`, `root`, `issuesUrl`, `plans` at `routes/project-state.mjs:29-59`; `prLists[root]` has `at` and `error` at `gh-lists.mjs:66,80-82`; `questionLists[key]` has `at` and `error` at `gh-lists.mjs:175-178`; `fence()` throws `LOST_LOCK` at `watcher-notify.mjs:32`; `parseRef`, `repoOf`, `sprintBoxHtml`, `ck-sp-dl`, `writeSprint(group, name, { status })`, `poComment`, `poReply`, `setPrs`, `gitRemote` exist). Small gap: the docs heading (see Docs).
- [x] Reference implementation mirrored, deviations justified (REST instead of `gh issue` because of GraphQL, `gh-lists.mjs:28-29`; own file, `routes.mjs` has 581 lines)
- [x] Breaking changes for changed symbols listed (consumer search done: `test/dashboard-route-modules.test.mjs:46` still finds `sprints.active(` at `watcher.mjs:234`; the existing tick tests pass `st = null`, so the sync does not run there; no other test stubs `sprintsNow` with a tick path)
- [ ] Wiring & registration matches the code (needs `QUESTION_TICKETS_MAX`, B1)
- [x] Scope stays inside the goal; no open decision is taken silently (the 3h-2 decisions stay open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the field on GET /api/ledger is covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (the tests for B2 and B3 must be able to fail, see the fixes)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in `.claude/settings.json:25,38`; the browser server command matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `auto-pipeline.sh:81`; no deny rule matches; no runner outside the test line)

```
Update the plan at .plans/20261212-210942-sprint-tracking-issue.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In D10 and step 5, slice the question reads with .slice(0, ctx.QUESTION_TICKETS_MAX), as watcher.mjs:82 and questionsState() (gh-lists.mjs:201-203) do. Add QUESTION_TICKETS_MAX to SPRINTS_NEEDS, to the step 6 key list, to the Wiring row and to fakeCtx(). Add a unit case: 21 tickets with the first 20 read gives true. (evidence: features/watcher/watcher.mjs:82, server.mjs:327)
2. In D3 and step 5, say that searchStart() takes the record as read at the start of the tick (the creating time of an earlier attempt), not the pending record that this tick just saved. With no earlier creating, use the sprint-confirmed time minus 10 minutes. With neither, read with no since (at most 10 pages). Prefer the earlier of the two times. Make the fake gh branch match /issues\?state=all/ (with or without since), before the triage branch. Make the fake filter rows by updated_at against since. Change the watcher test "Reuse after a lost record" so that the issue's updated_at is older than 10 minutes, so the test fails when the start time is "now minus 10 minutes". Add a searchStart() unit case for this. (evidence: plan step 5 create path; watcher-helpers.mjs:68-70 triage branch; watcher-helpers.mjs:756-762 writeSprint writes no sprint-confirmed event)
3. Make the marker search read the D2 repo too (issueRepo().repo) when it is not a repo of the group, each repo once. Add an issue-sync.test.mjs case: the first ticket is owner/repo#n outside the group, and after a lost create answer there is no second POST. (evidence: plan D2 and step 3 groupRepos(); sprints.mjs:116-119 parseRef; routes.mjs:51-55 checks only @project)

SHOULD FIX:
1. When the D10 gate holds for more than a few ticks, save a record error such as "waiting for the GitHub reads of the group" (no GitHub call), so that the card shows why there is no issue. As an option, check only the reads of the sprint's own plans. (evidence: plan step 5 "return with no change")
2. Give issueOf() the sprint status (issueOf(group, name, status)), or load sprint-issue.json once per sprintsState() call. (evidence: routes/project-state.mjs:73 calls sprintsState on each /api/state build)
3. Name the gone check: match /\bHTTP 404\b|\bHTTP 410\b/ on the raw gh output, so that both the real "gh: Not Found (HTTP 404)" and the fake "HTTP 404: Not Found" match. (evidence: plan step 2 and step 5)
4. Remove the start parameter of searchDone(), or say what it changes. Remove the repeated clause in D3. (evidence: plan step 3 searchDone, D3)
5. Name the gh cwd project of the edit path: the group project whose repoOf(issuesUrl) is the record's repo, else the first group project with a GitHub repo. (evidence: watcher-helpers.mjs:48, the fake keeps its data per cwd)
6. Say that issue-sync.mjs imports redact from ../../core/watch.mjs. (evidence: routes.mjs:18; routes-sprints.test.mjs:96-101)
7. After an incomplete search, wait some ticks before the next search (for example 10 ticks). (evidence: plan step 5, at most 10 pages for each repo at each tick)
8. In step 11, name "### Checkpoints" (docs/plans-dashboard.md:932) as the place of the new subsection. The "## Checkpoints" at line 864 is inside the sprint-file example.
9. Update the 3h-1 line of the parent plan (.plans/20261129-172836-conductor-parent.md:55): active or paused sprints, decisions D1 to D11.

ADD THESE EDGE CASES:
- A sprint that ends while its record is still pending (lost create answer): run one search and close the issue that it finds.
- An ended sprint whose file has errors keeps anyOpen() true and builds the full state at every tick: exclude it from anyOpen(), or let the close run.
- Sprint name reuse after an ended record with closed: true.
- A group repo that gives 403: the search error names the repo.
- The record's repo has no project in the group any more: the edit path has no cwd project.
- The last body of an ended sprint after a failed first try loses its saved checkpoint times (routes.mjs:514): write this down, or keep the state until closed: true.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

.plans/.validations/20261212-210942-sprint-tracking-issue-validation-claude-2.md
