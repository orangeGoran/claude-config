**Validation round:** 2

## Plan validation: 20261213-224917-suite-culprit-ticket.md

**Verdict:** APPROVE WITH CHANGES

The round 1 edits mostly hold up against the code. The ticket states, `greenOf()`, the first-parent check, the moved constants, the harness split, the four CTX keys and the `introText()` anchor sentence all exist and fit. One blocking gap: a `report` job takes the single job slot, and the plan does not change `view()` or `runNow()` for it. Everything else is non-blocking or an edge case.

Checked against: `features/test-line/branch-suite.mjs` (all 579 lines), `branch-suite-core.mjs`, `branch-suite.test.mjs` (harness lines 14-114, cases 395-554), `routes.mjs`, `routes-test-line.test.mjs:28-73`, `watcher-branch-suite.test.mjs`, `drawer.js`, `conductor.mjs` (`eventLine()`, `conductorSkips()`, `introText()` 344-415), `conductor-pure-conductor.test.mjs:127-173`, `watcher-notify.mjs:86-114` (`addEvents()`), `routes/gh-lists.mjs:16-27` (`gh()`, `ghProblem()`), `core/groups.mjs` (`ISSUES_RE`, `repoOf()`, `MEMBER_ASSOCIATIONS`), `server.mjs` CTX (516-519) and `/api/events` (574-585), `package.json` test glob, `.claude/settings.json`, `auto-pipeline.sh` `RUN_EXTRA_ALLOW`, the parent plan items 3A and 4.

### Blocking issues

1. [Edge cases / wrong data] The `report` job of `catchUp()` (step 8) and the `reportJob()` call inside `runJob()` (step 7) both hold `job`, and the plan does not change the two readers of `job`. Today `view()` sets `running: !!(job && job.project === p.name && job.branch === b)` (`branch-suite.mjs:566`). Step 8 says "`view()` shows it as not running", but step 9 does not list that change. `runNow()` answers `200 { running: true }` when `job.project === project && job.branch === branch` (`branch-suite.mjs:544`). So when the owner clicks ▶ Run now on a red branch while its catch-up report job runs (up to three 30-second `gh` calls, `gh-lists.mjs:19`), the page says "running" and no suite run ever starts: nothing is queued, and `startJob()` starts only `queued` (`branch-suite.mjs:447-449`). Fix: in step 9, make `view()` ignore a job whose `why` is `report`. In step 8 (or a new step), make `runNow()` treat a `report` job of the same branch like a job of another branch (queue it: `202 queued`). Add one test to `branch-suite-culprit.test.mjs`: ▶ Run now during a report job gives `queued`, and the full run starts after the report job.

### Non-blocking concerns

1. [Restart recovery] Step 3, "`setupFresh(r)` also gives true for the phase `culprit`", does nothing in practice. `setupFresh()` compares `now()` with `r.startedAt` (`branch-suite.mjs:195-198`), and `startedAt` is the job start (`branch-suite.mjs:390,393`). The culprit phase starts only after the full run and the flaky check, so it is almost always more than `SETUP_GRACE_MS` (5 min) after the job start. Suggestion: save a `phaseAt` time each time `child()` sets the phase (`branch-suite.mjs:400,403`) and in `checkoutAt()`, and compare the setup or culprit grace with `phaseAt`. Or drop the claim from step 3 and from the "restart" reasoning.
2. [Edge cases] The culprit search runs even when the project has no Test (one file) command. In that case `suiteIn()` skips the flaky check and returns red with `failed` filled (`branch-suite.mjs:354`), so step 6's condition `r.failed.length > 0` is true. Step 4 then runs `check-slot.mjs one`, which has no command (`check-slot.mjs:860`, "the command is not available yet"). Each file ends with a misleading `… ended with exit <code>`. Suggestion: add a rule to step 4 and a test: no `testScoped` in `bootOf(wt)` → `culpritReason: 'no Test (one file) command: no culprit search'`, and no run.
3. [Edge cases] `updateState()` gives false and writes nothing when this dashboard does not hold the watcher lock (`branch-suite.mjs:131`). Steps 5 and 7 do not read that result. If `save({ state: 'creating' })` or the `event: null` write gives false, the create or `addEvents()` still runs. The dashboard that holds the lock then sees `todo` or `event: 'red'` and repeats the work, so a duplicate issue or a repeated event is possible. Suggestion: in steps 5 and 7, run `gh issue create` and `addEvents()` only when the write before them gave true.
4. [Tests] Step 13 puts `issuesUrl` on the harness project, but it does not say what the fake `gh` answers by default. Each existing red-turn case of `branch-suite.test.mjs` (for example lines 452, 497, 529, 546) then goes through the ticket path and `reportJob()`. Suggestion: name the default answer, for example `{ ok: false, output: 'gh is not logged in' }`, which gives `failed` with no later catch-up work. Also say that the existing exact `calls.notes` checks (461, 538, 554) still pass because no culprit is found there.
5. [Tests] The intro has a length budget: `assert.ok(big.length < 15750, …)` at `conductor-pure-conductor.test.mjs:172`, with a budget comment for each plan (159-171). The new sentence adds about 170 characters. I did not measure the current length (running node is outside this review). Suggestion: have step 12 add a budget line to that comment ("the suite report rule adds at most 200"), and raise the limit if the measured length needs it.
6. [Tests] End-to-end: `view()` gives `ticket` as `{ state, url, ref, error }` (step 9). The expected value `{ state: 'failed', error: 'no GitHub repo' }` in "End-to-end tests" fails `deepEqual`. Suggestion: write `{ state: 'failed', url: null, ref: null, error: 'no GitHub repo' }`, or check the fields one by one.
7. [Steps] Step 8 says "right after `recover()` and before the `off()` check", but today both are in one condition: `if (await recover(pipes) || off() || lineBusy()) return;` (`branch-suite.mjs:500`). Suggestion: say whether `catchUp()` runs when `recover()` gives true (a live child of an earlier dashboard; a report job uses no worktree, so running is safe), and that it checks `job` and `ctx.holdsLock()` again after the `await` (as line 511 does).
8. [Steps] Step 6 binds `install = (w) => installIn(w, false, { installKey: key }, out, child)` and says "each call sets `key`", but that arrow function does not set it. `installIn()` gives `{ key }` or `{ key: null, stopped }` (`branch-suite.mjs:316-333`). Suggestion: write it as `async (w) => { const i = await installIn(…); key = i.key; return i; }`, and say in step 4 that `culpritSearch()` ends the file on `i.stopped`.
9. [File size] `branch-suite.mjs` has 579 lines (measured with `wc -l`). The plan adds `checkoutAt`, `greenOf`, the culprit wiring, `reportJob`, `catchUp` and the view fields, and gives no estimate against the "about 800 lines" rule of `apps/dashboard/AGENTS.md`. Suggestion: give a line estimate, or move `reportJob`/`catchUp` into a small module of the same folder if the file passes about 750 lines.
10. [Discrepancy] "Decisions taken for the owner" says that after a restart during the search "the tip runs again after 1 hour". `recover()` keeps `startedAt: r.startedAt` (`branch-suite.mjs:480`), and `dueBranch()` counts from that time (`branch-suite-core.mjs:31-34`). So the tip runs again 1 hour after the job start, which can be at once. Suggestion: change the wording to that.

### Edge cases the plan should address

- A turn to green while the red turn's work is still open (after a crash, `ticket.state` is `todo` or `creating` and `event` is `red`). Step 6 overwrites `event: 'red'` with `'green'`, so the red event is lost. Then the catch-up creates a "Suite red" ticket for a branch that is already green, and the green event carries `ticket: null`. Define one rule, for example: on a turn to green, a `todo` ticket becomes `failed` (`the branch turned green before the ticket was written`), and the green event is sent.
- A new turn to red while the previous turn's ticket is still `creating`. The new `{ state: 'todo' }` replaces it, so the old tip's possible issue is never searched. This is acceptable, but say so.
- `reportJob()` for a project that `projOf()` no longer finds (removed, or its pipeline turned off): `catchUp()` would pick the same entry on every tick. Define it: skip that project in `catchUp()`, or clear `event` and mark the ticket `failed`.
- A state write that keeps failing (disk full) makes `catchUp()` run `gh` on every watcher tick. Consider one attempt per tip per dashboard start.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`suiteTick`, `recover`, `start`/`startJob`, `runNow`, `view`, `setupFresh`, `installIn`, `flakyOutOf`, `noteChange`, `CHECK_SLOT`/`ONE_MS` at lines 20 and 30, `TEST_LINE_NEEDS`, CTX `gh`/`ghProblem`/`addEvents`/`repoOf`, the `introText()` sentence at `conductor.mjs:405`, `val()`, the harness symbols at `branch-suite.test.mjs:14-114`, the docs anchors)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the readers of `job`, `view()` running and `runNow()`, are not covered (Blocking 1)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (F9 handled in round 1; parent item 4 and "Open decisions: None" agree)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (GET `/api/suite` access is unchanged; the new fields are tested through view and the server test)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and `RUN_EXTRA_ALLOW`; `Bash(grep *)` at `.claude/settings.json:25`; the Browser test command matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `auto-pipeline.sh:81`; no test runner outside the test line; `branch-suite-helpers.mjs` is not matched by the `package.json` test glob)

```
Update the plan at .plans/20261213-224917-suite-culprit-ticket.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the report job invisible to the suite-run readers of `job`. In step 9, view() sets `running` only for a job whose `why` is not `report`. In step 8 (or a new step), runNow() treats a report job of the same branch like a job of another branch: it queues the request (202 queued). Add a test to branch-suite-culprit.test.mjs: ▶ Run now during a report job gives queued, and the full run starts after the report job. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:544, :566, :447-449)

SHOULD FIX:
1. Make the culprit-phase restart guard real: save a `phaseAt` time when the phase changes (child() and checkoutAt()) and compare the setup and culprit grace with it, or drop the setupFresh claim from step 3. (evidence: branch-suite.mjs:195-198, :390, :393, :400)
2. In step 4, end the search with no run when the worktree's bootstrap has no testScoped command (reason "no Test (one file) command: no culprit search"), and add a test. (evidence: branch-suite.mjs:354; .claude/scripts/check-slot.mjs:860)
3. In steps 5 and 7, run `gh issue create` and `addEvents()` only when the updateState() write before them gave true (no watcher lock means no write). (evidence: branch-suite.mjs:131)
4. In step 13, name the default answer of the fake gh (for example { ok: false, output: 'gh is not logged in' }), and say that the existing red cases still pass with it. (evidence: branch-suite.test.mjs:452, :461, :529-544, :546-554)
5. In step 12, add a budget line for the new intro sentence to the comment of the length check, and raise the limit if needed. (evidence: conductor-pure-conductor.test.mjs:159-172)
6. In End-to-end tests, write the expected ticket as { state: 'failed', url: null, ref: null, error: 'no GitHub repo' }, or check the fields one by one. (evidence: plan step 9, ticket shape)
7. In step 8, say whether catchUp() runs when recover() gives true, and that it checks `job` and holdsLock() again after the await. (evidence: branch-suite.mjs:500, :511)
8. In step 6, write the install binding so that it really sets `key` (async (w) => { const i = await installIn(…); key = i.key; return i; }), and in step 4 say that the search ends the file on `i.stopped`. (evidence: branch-suite.mjs:316-333)
9. Give a line estimate for branch-suite.mjs (579 lines today) against the 800-line rule, or move reportJob/catchUp into a small module of the same folder. (evidence: apps/dashboard/AGENTS.md, "A file stays under about 800 lines")
10. Correct "the tip runs again after 1 hour" to "1 hour after the job start". (evidence: branch-suite.mjs:480; branch-suite-core.mjs:31-34)

ADD THESE EDGE CASES:
- A turn to green while the red turn's ticket is todo or creating and its red event is unsent: define the rule (for example, the ticket becomes failed "the branch turned green before the ticket was written", then the green event goes) and test it.
- A new turn to red while the previous ticket is still creating: say that the old tip is not searched again.
- reportJob for a project that projOf() no longer finds: catchUp skips it, or clears its work, so it does not loop on every tick.
- A state write that keeps failing: catchUp must not run gh on every tick without end.

Do not change anything the validation did not flag.
```
