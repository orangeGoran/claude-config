**Validation round:** 1

## Plan validation: 20261225-203043-page-gets-last-state.md

**Verdict:** APPROVE WITH CHANGES

Method: review by reading only. No test ran and no server started. The checkout has a merge in progress; it was read as it is.

### Blocking issues

- [Design / would not work] The `turn()` of Step 1 does not split the active rows — plan Step 1 and Step 13; `apps/dashboard/routes/project-runs.mjs:293-306` (`Promise.all` over all active plans, which continue together after the shared `ps` read) — `turn()` is an async function, and the row code runs only after `await turn()` continues, one or more microtasks after the time check. When N callers wait for one shared `setImmediate`, the order is: caller 1 checks the time and returns, caller 2 checks the time and returns, … caller N, and only then the row work of caller 1, 2, … N. No work was done between the checks, so each check passes, and all N rows run in one block. The same occurs at the first call: all rows call `turn()` inside the first 20 ms, all pass, then all rows run. The `while` loop does not help. The result is that the active half of the blocked event loop stays, and two tests of the plan cannot pass ("each one runs in its own turn" in `pace.test.mjs`, "The same for 20 active plans" in `routes-project-runs.test.mjs`). The archived `for` loop is correct, because it has one caller — Fix: use one consumer for the active rows too. Keep `Promise.all` for the first part (file read, `pipelineRunInfo()`, live check), then build the rows in a sequential `for` loop with `await turn()` before each row. As an alternative, let the helper take the synchronous work (`slice(fn)`), check the time and run `fn` in the same block with no `await` between, and serialize the callers. Change the `timeSlices` text and its three-callers test to the chosen form.

### Non-blocking concerns

- [Flaky test] `state-load.mjs load <port> 1 1 --stale` "exits 0" uses the default limits — `apps/dashboard/bin/state-load.mjs:65-66,105` (`--max-usage-ms` 100, `--max-state-ms` 1000; a maximum at the limit gives exit 1) — on a loaded machine this fails. The existing test passes 60000 for each limit (`apps/dashboard/test/dashboard-state.test.mjs:305`). Do the same.
- [Verify] The owner command after the merge exits 1 and prints `FAIL` when one `/api/state` or `/api/usage` sample is slow, while the plan says that a high maximum is acceptable — `apps/dashboard/bin/state-load.mjs:105,115` — add high limits (`--max-state-ms=60000 --max-usage-ms=60000`), or say that only the median line counts and that the exit code does not.
- [Wrong decision text] "A click of the owner always shows … a request with an `Origin` header comes from the page" is not true for Shipyard's native Allow / Deny — `apps/plans-mac/src/main.swift:915-922` posts `/api/chat/answer` with `URLSession` and sets only `Content-Type`. After that click the page can show the permission as open for one or two more ticks. The Telegram buttons have the same effect: they come through no page request. Say "a click on the page", and name these two as accepted delays, or handle them (for example, `needFreshState()` for the path `/api/chat/answer`).
- [Discrepancy] Context says "at most 4 `git` processes at a time over all projects", but Step 14 puts only the `log` and `status` calls into the limiter — `apps/dashboard/routes/worktrees.mjs:81` starts one `git worktree list` per project outside it — with 6 projects there can be more than 4. Put that call through the limiter too (take and free its place before the per-worktree places, never hold one while it waits for another), or correct the text. The test counter must then count or leave out this call on purpose.
- [Missing test coverage] No test names the request `/api/state?stale=1` of `state-poll.js`: Tests list only `groups-page.test.mjs` and `dashboard-page-checklist.test.mjs`. This is the main request of the plan (`apps/dashboard/page/js/shell/state-poll.js:25`); when it is forgotten, all tests stay green. Add a check.
- [Test timing] The two end-to-end `POST /api/meta` cases depend on background builds of the earlier cases (a build takes 0.5 s with the slow `ps`). "The old build number" can then be a newer number than the test saved — read the build number with a plain `/api/state` directly before each POST, and compare with that number.
- [Breaking changes] The list does not name the consumers that keep `invalidateState()`: `features/after-merge/routes.mjs:8`, `features/launch/routes.mjs:25`, `features/pause-all/routes.mjs:9`, `features/stop-run/routes.mjs:9` and two rows in `server.mjs:628,681`. They stay correct, because the request handler of `server.mjs` runs `needFreshState()` before and after the route. One line in the plan prevents a wrong "consistency" change.
- [Comments] The doc comments that Steps 5, 9 and 14 make wrong are not named: `server.mjs:703`, `project-state.mjs:88-94`, `features/epics/routes.mjs:97-100`. Update them in the same step.

### Edge cases the plan should address

- A launch or a run ends while an active row waits for its turn: `live` was read before the wait, but `launch.launches` is read after it (`routes/project-runs.mjs:306,328`). `launches.delete(key)` at the end of the launcher (`features/launch/routes.mjs:98`) can then give a row with `live: false` and `launch: null` for a run that just started, and `globalRunning()` of the gate counts from these rows (`features/launch/gate.mjs:77-82`). The race exists today during the `ps` read; the turns make it longer. Take the launch entry of each row before the live check, or say why the pending count of the launch line is sufficient.
- A plan moves between `.plans/` and `done/` during the archived loop: the loop now has gaps. `planFacts()` gives null and the row shows its slug as the title for one build. Say that this is accepted.
- `DASH_STATE_STALE_MS=0`: `envMs()` accepts 0 (`core/env.mjs:13`), so no old answer goes out. State it in the docs row.
- `groupState(group, { stale: true })` parses the full state body of some megabytes on each ledger request, on the main thread. Keep the parsed projects with `lastState`, or accept the cost in the plan. A shared parsed object must not be changed by `ledgerState()`; a parse per call is safe.

### Checked and correct

- The files, symbols and signatures named in Context, Reference implementation and Wiring exist (`buildStateBody`, `groupState`, `stateGen`, `logOnce`, `redact`, `refreshOnce`, `freshLists`, `EPICS_NEEDS`, `envMs`, `WT_TTL` = 15000, the `setImmediate` turn in `chat-search.mjs:201`). All files marked "modified" that were opened or listed exist.
- `freshLists()` is the only use of `invalidateState` in the epics module (`features/epics/routes.mjs:104`).
- `GET /api/sprint` calls `groupState()` with one argument; the Telegram poll uses `ledgerState()` and the new argument is optional.
- `dash.mjs`, `restart.mjs` and `state-load.mjs` ask without `stale`, so they keep fresh answers.
- `crossSiteReason()` accepts an `Origin` equal to the `Host`, also behind Caddy (`server.mjs:229-239`).
- The parent plan lists no open decision, and the scope matches its item 1. `docs/roadmap.md:80` has the parent plan line that Step 17 changes.
- Each check-slot command has an allow rule (`.claude/settings.json:38` and `RUN_EXTRA_ALLOW`), and no deny rule matches. The test dashboard start has a rule only in the form `DASH_PORT=* node apps/dashboard/server.mjs*`, so `DASH_PORT` must be the first variable of the command.

### Not verified

- The measured times of the parent plan. A run of `state-load.mjs` would show them.
- The statement about the open `from-pipeline` tickets. `gh issue list` would show it.
- If each text of `docs/plans-dashboard.md` that gives the 15 s of the worktree list is covered by Step 17. A read of the "15 s" lines (319, 616, 1251, 1510) would show it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [ ] Reference implementation mirrored, deviations justified (the `turn()` of the reference has one caller; the plan uses it with many)
- [ ] Breaking changes for changed symbols listed (consumer search done; the consumers that keep `invalidateState()` are not named)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no new endpoint; success and 403 are covered, `stale` has no invalid value)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the `state-poll.js` request has no test)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261225-203043-page-gets-last-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the turn design of Steps 1 and 13: with many callers of an async turn(), all callers pass the time check before the first one does its row work, so all active rows still run in one block. Build the active rows in a sequential for loop with one turn() per row (after a Promise.all for the file read, the run info and the live check), or let the helper run the synchronous work itself directly after the check. Change the timeSlices text and the three-callers test of pace.test.mjs to match. (evidence: apps/dashboard/routes/project-runs.mjs:293-306)

SHOULD FIX:
1. Pass high limits (--max-state-ms=60000 --max-usage-ms=60000) in the state-load --stale test, and in the owner command or say there that only the median counts. (evidence: apps/dashboard/bin/state-load.mjs:65-66,105; apps/dashboard/test/dashboard-state.test.mjs:305)
2. Correct "A click of the owner always shows": Shipyard's native Allow / Deny and the Telegram buttons send no page request with an Origin header. Accept the delay in the text, or handle /api/chat/answer. (evidence: apps/plans-mac/src/main.swift:915-922)
3. Put `git worktree list` through the limiter too, or correct "at most 4 git processes at a time over all projects". (evidence: apps/dashboard/routes/worktrees.mjs:81)
4. Add a test that state-poll.js asks for /api/state?stale=1. (evidence: apps/dashboard/page/js/shell/state-poll.js:25)
5. In the two POST /api/meta end-to-end cases, read the build number with a plain /api/state directly before the POST. (evidence: apps/dashboard/test/dashboard-state.test.mjs:132-134)
6. In Breaking changes, name the consumers that keep invalidateState() and why they stay correct. (evidence: apps/dashboard/features/launch/routes.mjs:25, features/after-merge/routes.mjs:8, features/pause-all/routes.mjs:9, features/stop-run/routes.mjs:9, server.mjs:628,681)
7. Name the doc comments to update. (evidence: apps/dashboard/server.mjs:703, apps/dashboard/routes/project-state.mjs:88-94, apps/dashboard/features/epics/routes.mjs:97-100)

ADD THESE EDGE CASES:
- A launch ends while an active row waits for its turn: live was read before, launches after, and the launch gate counts from the row.
- A plan moves between .plans/ and done/ during the archived loop.
- DASH_STATE_STALE_MS=0 turns old answers off.
- The cost of parsing the full state body on each stale ledger request.

Do not change anything the validation did not flag.
```
