# Plan: Plan rows stay in memory

- **Base**: main
- **Parent**: `.plans/20261225-203042-fast-dashboard-state-parent.md`
- **Tickets**: #515
- **Sprint**: fast-dashboard
- **Lane**: fast

## Goal

A state build reads much less from disk. The server keeps the part of each plan row that comes from many small files (sessions, validation rounds, worktree, chat file) and the parsed run report. It reads them again only when one of their sources changed. A state build starts no synchronous `lsof`. This is plan 2 of the parent plan.

Example: the archived plan `20261101-100000-a` has 3 session files and 4 validation reports. Today each build does about 15 file calls for its row. After this change a build checks its plan file, its chat file and its transcript folder, and takes the rest from memory. At 10:00 the owner opens Claude in the worktree of that plan: a new session file appears, so the next build reads the row again and shows the new session.

## Context

- This plan is written on the code of PR #517 (branch `auto/20261225-203043-page-gets-last-state`, plan 1) and runs on top of it. All names below are from that branch.
- Parent plan sections: Measured, Plans item 2, Decisions.
- Measured on 2026-12-26 with an inline Node script that counted the file calls of the second `listPlans()` of each of the 6 registered projects (341 active and 1,041 archived plans, load average 54): 21,790 file calls. The largest parts: 6,103 `existsSync` of worktree paths, 4,591 `stat` of session files, 2,854 `stat` of validation reports, 1,382 each for the validation folder, the chat file (one failed or good read, one `existsSync`) and the transcript folder, and 144 full reads of a run report (64 ms, the slowest part).
- `claudeProcessCwds()` in `apps/dashboard/routes/project-runs.mjs` runs `lsof` with `execFileSync`, at most once in 4 s, and holds the event loop for its full time.
- Already in memory after plan 1: the parsed header of each plan file (`planCache`), the folder list of the validation reports (`validIndexes`), the session ids of a transcript folder (`sessionDirs`).
- What stays fresh in each build, because it costs no file call per row: summary, meta (status, tags, hold), pull request, chat state, launch state, waits, start order.
- Old data: none. The memory is in the server process only and starts empty.
- Open pipeline tickets: read with `gh issue list --label from-pipeline --state open` on 2026-12-26. None has this cause. #505 and #508 are in the same sprint and have their own plans.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **Keep only the disk part of a row, not the full row.** The memory sources of a row (meta, pull request, chat, launch) change often and cost nothing to read, so a kept full row would need a long key for no gain.
- **Active and archived rows use the same memory.** They have the same disk part, so one function serves both. Archived rows are 1,041 of 1,382.
- **The sources are checked with a few file calls, not with file events.** File events are plan 3 of the parent plan.
- **A kept disk part is read again after 60 to 120 s (`DASH_ROW_RECHECK_MS`, default 60000, max 600000, 0 turns the memory off).** Two sources can change with no sign in the checked files: a session file that grows, and a report file whose text is written later. A row with a sign of such work is not kept at all (step 8), so this limit is only for the rare rest. The random part spreads the reads over many builds.
- **`DASH_STATE_CACHE_MS=0` also turns the memory off**, as it does for the old answers of plan 1, so each test server that sets it keeps its exact rows. The report memory of step 4 stays on: its key (mtime, size, inode, settled) has no time limit and gives no old value.
- **An `lsof` that the time limit stops gives "not known", never "not live".** The live check guards Discard, which resets a worktree. While the folders are not known, a transcript change in the last 10 minutes is enough for "live", and no row is kept. A missing `lsof` gives an empty answer, as today.
- **The one-time synchronous reads stay**: `git remote get-url` (once per project and server run, `issuesUrlFor()`) and `auto-pipeline.sh --describe` (once per change of the script, `pipelineModes()`). Ticket #515 names `lsof`, which runs again and again. A change of these two would make `resolveProject()` asynchronous for all its callers.

## Hard rules

- **Restart after dashboard changes.** The change touches the server. The run report lists `after merge: npm run restart` under Open items.
- **No npm dependencies.** Only Node built-ins.
- **Public repo: no private data.** Tests use made-up names. The numbers in this plan name no project.
- **Global rules affect every project.** Not touched: no change in the root `CLAUDE.md` or in `skills/`.
- **Never stop processes by name.** The new server test stops its server with `stop(child)`, as its neighbours do.
- **Tests for logic changes.** See Tests.
- **Docs: current state only.** `docs/plans-dashboard.md`, `docs/roadmap.md` and `apps/dashboard/AGENTS.md` describe only the new state.

## Contracts

None. The rows of `/api/state` keep their fields and values. `DASH_ROW_RECHECK_MS` is a new environment value.

## Reference implementation

- Closest existing pattern: `planFacts()` with `planCache`, and `processLines()` with `psRead`, both in `apps/dashboard/routes/project-runs.mjs`.
- Files read end to end: `apps/dashboard/routes/project-runs.mjs`, `apps/dashboard/routes/project-state.mjs`, `apps/dashboard/features/plans/project-plans.mjs`, `apps/dashboard/features/plans/routes.mjs`, `apps/dashboard/core/pace.mjs`, `apps/dashboard/core/plan-tree.mjs`, `apps/dashboard/core/env.mjs`. Read in the parts that matter: `apps/dashboard/features/chat/routes.mjs` (`planSessions()`, `loadChat()`, `chatFile()`), `apps/dashboard/server.mjs`, `apps/dashboard/features/launch/gate.mjs` (`globalRunning()`), and the two unit test files below.
- Mirror: `processLines()` / `psRead` → the asynchronous `claudeProcessCwds()` / `cwdsRead`; `planCache` (key from mtime, size and inode, kept only when the mtime is `RACY_MS` old) → the report memory in `project-plans.mjs` and `rowMemory()`; `sessionIds()` (folder read again when its mtime changes) → `folderNames()`; `STATE_STALE_MS` → `ROW_RECHECK_MS`.
- Deviations: `rowMemory()` has a time limit, which `planCache` does not have — a session file can grow with no change of its folder. `statMemo()` of `apps/dashboard/core/watch.mjs` does not fit: it is asynchronous, has no time limit, and keeps nothing when no source file exists, which is the normal case for a chat file. `claudeProcessCwds()` can give null, which `processLines()` also does after a failed read.

## Affected files

- `apps/dashboard/core/row-memory.mjs` — new: settled(), fileStamp(), folderNames() and rowMemory()
- `apps/dashboard/routes/project-runs.mjs` — modified: asynchronous lsof, and the disk part of the rows from memory
- `apps/dashboard/features/plans/project-plans.mjs` — modified: the parsed run report stays in memory, validationIndex() is given out, new emptyReportAt()
- `apps/dashboard/server.mjs` — modified: DASH_ROW_RECHECK_MS in the help text, the constant and the shared context
- `apps/dashboard/test/row-memory.test.mjs` — new: unit tests of the new module
- `apps/dashboard/test/routes-project-runs.test.mjs` — modified: tests of the kept rows and of the asynchronous lsof
- `apps/dashboard/features/plans/routes-project-plans.test.mjs` — modified: tests of the kept report and of emptyReportAt()
- `apps/dashboard/test/dashboard-state.test.mjs` — modified: one end-to-end test with the memory on
- `apps/dashboard/AGENTS.md` — modified: one rule for a new disk source of a plan row
- `docs/plans-dashboard.md` — modified: one row in the Environment table
- `docs/roadmap.md` — modified: the Page paragraph and the Fast dashboard state item
- `changelog.d/20261226-plan-rows-stay-in-memory.yaml` — new: the release note

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `settled`, `fileStamp`, `folderNames`, `rowMemory` | `apps/dashboard/core/row-memory.mjs` | the same file | `apps/dashboard/routes/project-runs.mjs` (all), `apps/dashboard/features/plans/project-plans.mjs` (`settled`, `fileStamp`) | none: a feature may import `core/` |
| `ROW_RECHECK_MS` | `apps/dashboard/server.mjs` | `CTX` | `projectRunsRoutes(ctx)` | `CTX` and `PROJECT_RUNS_NEEDS` |
| `validationIndex`, `emptyReportAt` | `apps/dashboard/features/plans/project-plans.mjs` | the return object of `projectPlansRoutes()` | `listPlans()` through `ctx.projectPlansNow()` | none: `plansRoutes()` copies all property descriptors |

## Breaking changes

- `claudeProcessCwds()` gives a promise, and `chatActiveIn()` takes the set of folders (or null) as its first argument. `projectRunsRoutes()` gets an optional second argument; `server.mjs` does not pass it. Consumers: only `liveIn()` and `listPlans()` in the same file (searched with `grep -rn` over `apps`, `docs`, `test` and `scripts`). The `claudeCwds` getter and setter of the return object have no consumer and go away.
- `pipelineLive(proj, slug)` keeps its signature. Its answers change only when the time limit stops `lsof`: then a new transcript alone gives true.

## Steps

1. **New module.** Create `apps/dashboard/core/row-memory.mjs` with ASD-STE100 doc comments. It imports only `node:fs` and `RACY_MS` of `./watch.mjs`:
   - `settled(mtimeMs)`: true when the mtime is 2000 ms or more in the past (`RACY_MS`).
   - `fileStamp(file)`: `{ key: '<mtimeMs>:<size>:<ino>', mtimeMs }` from `statSync(file, { throwIfNoEntry: false })`, or null when the file is missing.
   - `folderNames()`: gives `pass()`. `pass()` gives a function `names(dir)` that returns the Set of the names in `dir`. In one pass it looks at each folder one time. Between passes it reads a folder again only when its mtime changed or when the last read was not settled. A missing folder, or a path that is no folder, gives an empty Set.
   - `rowMemory({ now = Date.now, random = Math.random } = {})`: gives `{ get(project, slug, sig), set(project, slug, sig, value, ms), drop(project, slug), prune(project, slugs) }`. `set` stores the value with the end time `now() + ms * (1 + random())` and the mtime of the folder `value.transcriptDir` (null when missing), and stores nothing when that folder exists and is not settled. `get` gives the value only when `sig` is the same, the end time is not reached and the folder mtime is the same; else it removes the entry and gives null. `prune` removes the entries of the project whose slug is not in the Set `slugs`.
2. **Unit tests of the module.** Create `apps/dashboard/test/row-memory.test.mjs` (see Tests).
3. **One `settled()`.** In `project-runs.mjs` and `project-plans.mjs`, remove the local `RACY_MS` and `settled` and import `settled` from the new module (`../core/row-memory.mjs`, `../../core/row-memory.mjs`). Keep the comments that explain the rule in the new module only.
4. **The run report stays in memory.** In `project-plans.mjs`, add `reportFacts(file)` before `pipelineRunInfo()`: it takes `fileStamp(file)` first (null → null, and the entry goes), then gives the kept entry when its key is the same, else reads and parses the file. The entry holds `content`, `r` (`parseReport()`), `status`, `outcome` (with the `stale` rule of today), `lastEvent`, `startedAt`, `phase`, `finishDone` and `opened`. Keep it only when the mtime is settled. At 500 entries, clear the map first, as `limitMemo` does. `pipelineRunInfo()` makes a new run object from it on each call: new copies of `links` (each item too), `phase` and `opened`, and `limit`, `limitStop`, `minutes`, `usage` read as today. `markBlocked()` changes the run object, so the kept entry must never be the run itself. The three hidden fields stay as they are.
5. **`emptyReportAt(proj, slug)`.** In the same file, next to `validationRounds()`: the newest mtime (ms) of the validator reports of the plan that have no text (`hasText()` false), or null when there is none. Add `validationIndex` and `emptyReportAt` to the return object.
6. **`lsof` without a block.** In `project-runs.mjs`, change `claudeProcessCwds()` to the form of `processLines()`: it gives a promise of the Set (or null, see below), calls that come while a read runs share it, and a result is used for 4 s from its end. The read uses `execFile('lsof', ['-a', '-c', 'claude', '-d', 'cwd', '-Fn'], { timeout: lsofMs, maxBuffer: 16 * 1024 * 1024 }, …)` in a `try`. The results:
   - No error, or an error whose `code` is a number (the normal exit 1 of `lsof`): the Set of its output.
   - No `lsof` (`code` is `ENOENT`): an empty Set, as today.
   - Any other error (the time limit, the buffer limit): null, which means "not known".

   Each result, null too, starts the 4 s window, so a slow `lsof` does not start again for each call. The promise never rejects. The two times are options for the tests: `projectRunsRoutes(ctx, { lsofMs = 10000, cwdsMs = 4000 } = {})`. Set `cwdsRead` in the same way as `psRead`: an async function that awaits the read and then sets it to null. `chatActiveIn(cwds, wtPath)` takes the Set or null: with null it skips the folder check and decides from the transcript only. Remove the import of `execFileSync` and the `claudeCwds` getter and setter.
7. **The live check.** `liveIn(lines, cwds, proj, slug)` gets the Set (or null) as its second argument. `pipelineLive()` reads the process lines first, and calls `claudeProcessCwds()` only when no line has the run mark and no chat of the plan is open or parked, as today. In `listPlans()`, start `claudeProcessCwds()` just before `processLines()` when the project has a pipeline. Await the lines, copy the launch entries at once (they must be of the same moment as the lines, as today), and then await the Set. A project with a pipeline and no active plan reads only the Set, for its archived rows. A project with no pipeline reads neither and uses an empty Set.
8. **The disk part of a row.** In `project-runs.mjs`, add `readDisk(proj, slug)`: `{ validations, worktree, asked, ...chat.planSessions(proj, slug) }`, with the same expressions as the two row literals have today. Add `diskOf(proj, slug, { names, reports, cwds, live })`, where `names` is the lookup of this pass and `reports` is `projectPlans.validationIndex(proj)`:
   - With `ctx.ROW_RECHECK_MS` not above 0 (or not set), it gives `readDisk()` and does nothing else. It must not call `chats.has()` then: a present test counts these calls.
   - For a project with no pipeline, the log stamp is `fileStamp(path.join(proj.logsDir, slug + '.log'))`: its session ids come from that log, and Clear run deletes it. For a pipeline project it is null.
   - It finds the worktree path and if it exists from `names(proj.worktrees)` and `names(proj.legacyWorktrees)`, with the rule of `worktreeOf()`: the legacy path only when the first folder does not have the slug and the legacy folder has it.
   - The row is busy when `live` is true, a chat of the plan is open or parked, `cwds` is null, or `cwds` has the worktree path. A busy row: `drop()`, then `readDisk()`.
   - The chat stamp is `fileStamp(chatFile)` when `names(path.dirname(chatFile))` has its base name, else null.
   - `sig` is `JSON.stringify([proj.root, proj.hasPipeline, worktree path, worktree exists, chat stamp key, log stamp key, the report file names of the plan])`.
   - A hit of `get()` gives a copy with new session objects, so no row shares an object with the memory (the rule of `ticketsOf()`).
   - A miss calls `readDisk()` and keeps a copy with `set(…, ctx.ROW_RECHECK_MS)`, but not in these cases: the chat file or the log is not settled; `worktree` of the result differs from the "worktree exists" part of `sig` (it went away in between); a session changed in the last `CHAT_ACTIVE_MS`; `emptyReportAt()` is in the last `CHAT_ACTIVE_MS` (a validator still writes); the result has `addDirs` (an upgrade chat, whose folder comes from another file).
   - The function is synchronous. Its doc comment says that no `await` may come between the read and `set()`, so two builds that overlap cannot keep an old value.
9. **Use it in both loops.** In `listPlans()`, replace `validations`, `worktree`, `...chat.planSessions(proj, slug)` and `asked` of the active and the archived row with `...diskOf(…)`. Take a new `names` pass and a new `reports` index after the live check for the active rows, and both again before the archived loop, so the worktree of a row is not older than its live check. At the end, call `prune()` with the slugs of all rows, next to `prunePlanCache()`.
10. **The setting.** In `server.mjs`: add `DASH_ROW_RECHECK_MS=<n>` to the help text after `DASH_STATE_STALE_MS`; add `const ROW_RECHECK_MS = STATE_CACHE_MS > 0 ? envMs('DASH_ROW_RECHECK_MS', 60000, 600000) : 0;` after `STATE_STALE_MS`, with a one-line comment; add `ROW_RECHECK_MS` to `CTX` next to `STATE_STALE_MS`. Add it to `PROJECT_RUNS_NEEDS`.
11. **Tests of the routes.** Extend the three test files (see Tests).
12. **Docs.** In `docs/plans-dashboard.md`, add the `DASH_ROW_RECHECK_MS` row after `DASH_STATE_STALE_MS` in the Environment table: what is kept, the default, the maximum, `0`, and that two things can show up to 2 minutes later: the size and time of a session that goes on after a pause of more than 10 minutes when no Claude process is open in the plan's worktree (for example a session in the repo root), and a report text written late. In `docs/roadmap.md`, add one sentence to the Page paragraph (the server keeps the disk part of each plan row in memory) and change the Fast dashboard state item: plans 1 and 2 are built (`.plans/done/20261226-021806-plan-rows-stay-in-memory.md`), plan 3 is not written yet. In `apps/dashboard/AGENTS.md`, add one rule: a new field of a plan row that comes from a file goes into `readDisk()`, and its source goes into the `sig` of `diskOf()`; a field from memory stays in the row literal.
13. **Release note.** Add `changelog.d/20261226-plan-rows-stay-in-memory.yaml` with `/changelog-entry` (kind `performance`, audience `both`, scope `dashboard`). The internal note names `DASH_ROW_RECHECK_MS` and `npm run restart`.

## Tests

### Unit tests

`apps/dashboard/test/row-memory.test.mjs`:

- `folderNames`: a missing folder gives an empty Set. A settled folder is not read again: add a file, set the old folder mtime back, and a new pass still gives the old names. A new mtime reads it again. In one pass a changed folder keeps its first answer.
- `rowMemory.get`: the same `sig` gives the value. Another `sig`, a new mtime of the transcript folder, and a removed transcript folder each give null.
- `rowMemory` time limit with a made-up clock: with `random` 0 and `ms` 60000 the value is there at 59,999 ms and gone at 60,000 ms; with `random` 0.5 it is there at 89,999 ms.
- `rowMemory.set` keeps nothing when the transcript folder changed just now. `prune` removes only the missing slugs of its own project.

`apps/dashboard/test/routes-project-runs.test.mjs`, with `ROW_RECHECK_MS: 60000` in the context and a `planSessions` stub that counts its calls per slug and gives a settled transcript folder:

- Two builds of one active and one archived plan call `planSessions` one time per plan, and the rows of both builds are deep equal.
- One case per source, each with a second plan that must not be read again: the chat file is added; the chat file changes; the worktree folder is added; the worktree goes to the legacy folder; a validation report is added; a session file is added; for a project with no pipeline, the run log changes, and the run log is deleted. The changed plan is read again and its row shows the change.
- A changed meta status, summary and pull request show in the next build with no new `planSessions` call.
- Not kept: an open chat, a parked chat, a session that changed 1 minute ago, an empty report of 1 minute ago, a result with `addDirs`, a result whose `worktree` is not what the folder list says, and a worktree that the fake `lsof` names. After the chat closes, the next build reads the row one time more and does not show the value from before the chat.
- A change to `row.sessions[0]` does not reach the next build.
- A plan that moves from the plans folder to `done/` shows as archived, with the right title and with no old value.
- `ROW_RECHECK_MS: 0` calls `planSessions` for each row of each build.
- `lsof`: 5 `pipelineLive()` calls that start together make one `lsof` call; exit 1 with output counts; a missing `lsof` gives not live. With `lsofMs: 200` and a fake `lsof` that waits longer, and no `skill-auto-pipeline` line, `pipelineLive()` gives true for a plan with a transcript of 1 minute ago and false for one of 11 minutes ago; a second call in the window starts no new `lsof`. With `cwdsMs: 0` and a fake `lsof` that answers again, the next call gives false for a folder that `lsof` does not name, and the fake `lsof` was called one time more. The fake `lsof` waits 0.3 s in one case, and a `setImmediate` counter goes up in that time (with `execFileSync` it cannot).

`apps/dashboard/features/plans/routes-project-plans.test.mjs`:

- A settled report is parsed one time: write another text of the same length, set the old mtime back, and `pipelineRunInfo()` gives the old status; a new mtime gives the new one. A report changed just now is read again on each call.
- A change to the returned run (`status`, `links`, `opened`, `blocked`) does not reach the next call. The hidden fields `content`, `denial` and `reportOutcome` are there and not enumerable on a kept report too.
- `emptyReportAt()`: null with no report and with reports that have text; the mtime of an empty one.

### End-to-end tests

`apps/dashboard/test/dashboard-state.test.mjs`, a server with `DASH_STATE_CACHE_MS=1` and `DASH_ROW_RECHECK_MS=600000`, and a pipeline project with an archived plan that has one old session file and one old validation report:

- After the first `/api/state`, the session file grows, and the test sets its old mtime and the old folder mtime back. The next answer still has the old size: this proves that the row comes from memory.
- A second session file and a second round of validation reports show in the next answer.
- With `DASH_STATE_CACHE_MS=0` the grown session shows at once.

There is no new or changed endpoint, so there are no access cases.

### Harness constraints

The time and the number of file calls of a build on a busy computer cannot be a test assertion. The unit tests count the calls of the stubs, and the owner measures the time after the merge. A test that needs a settled file sets its mtime with `utimesSync`; it never sleeps 2 s.

### AI output

None.

## Browser test

None — the page does not change and `/api/state` keeps its fields. The end-to-end test reads the same answer that the page reads.

## How to verify

```bash
node .claude/scripts/check-slot.mjs one apps/dashboard/test/row-memory.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-project-runs.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/plans/routes-project-plans.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-state.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/routes-project-state.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-plans.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-runs.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/launch/gate-live.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/features/chat/dashboard-chat.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/dashboard-route-modules.test.mjs
node .claude/scripts/check-slot.mjs one apps/dashboard/test/features.test.mjs
grep -c execFileSync apps/dashboard/routes/project-runs.mjs
```

The last command must print `0`. `grep -c` then ends with exit code 1: that is the good result here.

After the merge, by the owner in the main checkout: run `node apps/dashboard/state-load.mjs load 4899 1 60 --max-state-ms=60000 --max-usage-ms=60000` before and after `npm run restart`, with a similar load on the computer. The median of `/api/state` must be lower after it. This call has no `--stale`, so it measures the builds.
