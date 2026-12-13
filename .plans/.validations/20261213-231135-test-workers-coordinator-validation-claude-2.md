**Validation round:** 2

## Plan validation: 20261213-231135-test-workers-coordinator.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are in the plan and mostly hold. These are correct now:
- `resolveProject()` and `cleanEntry()` both keep `testWorkers`. The settings panel sends whole entries back (`features/settings/panel.js:206`, `:355`), so the key survives a Settings save.
- The routes builder has defaults for every option, so `featureRoutes()` can call it with only `ctx` (`features/index.mjs` `featureRoutes`).
- The client loads with `import()`, so a copy of only `check-slot.mjs` (`watcher-branch-suite.test.mjs:28`) still works.
- The worker's done line is removed before the output reaches `wait`, and worker job-folder paths in the output are replaced with the local root.
- Duplicate runs use reserve → `withdraw()` → confirm.
- Worker capacity uses the min rule, the worker refuses a non-empty `stack.installCmd`, only origin branches spill, origins with a login are refused, and the worker-port setting moved to `workers.json`.

Two new gaps came with these fixes. The wrapper has no state for "withdrawn, confirm not answered yet", so the old gone path puts the part back in the line. And the routes test can touch the real pool folder. Both are small text fixes to the plan.

### Blocking issues

- [Edge cases / duplicate run] Steps 4–5 give a part no state between "`withdraw()` gave true" and "confirm answered". Today's poll loop treats a `wait` part whose ticket file is missing as gone and puts it in the line again. Evidence: template `check-slot.mjs:1121-1126` (`if (p.state !== 'wait') continue; … if (!l) { gone.push(p); continue; }`) and `:1152-1159` (enqueue again, `ticket <n> was gone; in line again`). Step 4 retries `confirmPart()` "at each poll with the same id up to 10 s", so after one lost confirm answer the part is still `wait` with its ticket deleted. At the next poll the gone path makes a new local ticket. When the later confirm gives `given`, `p.state = 'remote'`. The new ticket stays in the line, `startHead()` turns it to `run`, and it holds cores that no child uses until the wrapper ends (`release()` only at the end, `:1184`). It also counts as `ahead` for other runs. No test covers a lost confirm answer. Fix:
  - Name a third part state, for example `confirming`. Set it when `withdraw()` gives true.
  - The gone scan, the run start and `ticketsAhead()` skip it. The loop end condition counts it as `wait` and `remote` do. A signal or a pool failure cancels it as it cancels `remote`.
  - Add a wrapper test: the fake coordinator drops the first confirm answer, the second confirm gives `given`, the line has no second ticket of the part, and the part does not run locally.

- [Test data / real pool] The routes test can write and delete `remote.json` in the owner's real pool folder. Evidence: step 8 writes `<pool>/remote.json` at `poolDir(ctx.ENV)`, and `close` deletes it. `poolDirOf(env)` falls back to `os.homedir()/.cache/claude-check-slots` when `CHECK_SLOT_DIR` is not set (template `check-slot.mjs:134-136`). The test process runs with the real HOME. The Tests section describes `routes-test-workers.test.mjs` as "a fake `ctx`" but does not say that `ctx.ENV.CHECK_SLOT_DIR` and `ctx.CENTRAL` are temp folders. The case "close deletes it" would delete the real dashboard's `remote.json`, which stops the owner's live spill until the next restart. Also:
  - The `featureRoutes([entry], ctx)` case uses the real `startWorkerPort`. With a `bind` it would listen on the default port 4897.
  - The worker test does not say `--home` is a temp folder. The default `~/.cache/claude-test-worker` gets `<home>/jobs/*` deleted at start (step 10).

  Fix: in the Tests section, state that every routes test `ctx` has `ENV: { CHECK_SLOT_DIR: <temp> }` and `CENTRAL: <temp>`, that the `featureRoutes` case has no `workers.json` (or a free port), and that the worker test passes `--home <temp>`.

### Non-blocking concerns

- [Reference / import cycle] Step 2 says `remoteOutput()` removes the done lines with "the `DONE_RE` text of `check-slot.mjs`". `DONE_RE` is not exported (template `check-slot.mjs:898`). If the implementer exports it and imports it statically into `check-slot-remote.mjs`, the run hangs. `check-slot.mjs` is the entry module and is still waiting on its top-level `await main()` (`:1205`). `import('./check-slot-remote.mjs')` would then wait for `check-slot.mjs` to finish evaluating, which is a deadlock: Node exits with code 13 ("unsettled top-level await"). The wrapper test would show it, but late. Suggestion: state that `check-slot-remote.mjs` has no import of `check-slot.mjs`. It keeps its own copy of the done regex, and a test compares the two texts.
- [Edge cases / duplicate remote run] Step 4: "`dropped` or 10 s of null → put the part in the line again". If the coordinator got the confirm and only the answer was lost, the worker runs a job that nobody reads, next to the local run. Suggestion: call `cancelJob()` before the enqueue in the 10 s null path. Step 5 already does this for `lost`/`refused`.
- [Edge cases / pool failure] After a lasting pool error the loop breaks and gives back only the `wait` tickets (template `check-slot.mjs:1180-1182`). Step 5 cancels `remote` parts only on a signal. Suggestion: cancel `remote` (and `confirming`) parts on `poolFail` too.
- [Edge cases / dashboard restart] A dashboard restart empties the book. The wrapper treats 404 as lost and runs the part locally (Contracts, the job answer). The worker's beat then gets 404, but step 11 stops the job only on 410. Suggestion: the worker stops the job's group on a 404 beat too.
- [Edge cases / root replacement] The worker sends "the job folder as `root`". The commit's `check-slot.mjs` runs from `git rev-parse --show-toplevel` (`:948`), which gives the real path. Below a temp folder on macOS (`/var/…` → `/private/var/…`) the two texts differ, so the replacement misses. This happens in the worker test with a temp `--home`. Suggestion: send `realpathSync(jobDir)` as `root`. `normalizeFailed()` in `suite-mark.mjs:800-810` and `failedFiles()` in branch-suite already compare real paths.
- [Edge cases / body limit] The worker sends at most 4 MB of output, and the done body limit is 5 MB (step 7). JSON escaping can make the body larger: each newline becomes `\n` (2 bytes), and each control character becomes 6 bytes. A 413 gives no done, so the job ends as `lost` after 30 s and runs again locally. Suggestion: the worker cuts the output so the encoded body stays under 5 MB, or the body limit is set from the 4 MB cut plus the worst-case escaping.
- [Contracts / remote.json lifetime] Contracts say `remote.json` is "deleted when the worker port closes". `server.mjs` has no shutdown hook (no `process.on(`, `SIGTERM` or `close()`; grep on `apps/dashboard/server.mjs`). `launchctl kickstart -k` (`bin/restart.mjs:65`) kills the process, so the file stays after every stop. Also, when the owner removes `bind` and restarts, the old file stays. Suggestions:
  - At start with no `bind`, delete a `remote.json` that is left.
  - `close` deletes only a file that this process wrote, so a test dashboard by hand with the real HOME (the AGENTS.md "Run a test dashboard by hand" row) whose listen failed cannot delete the real one.
  - State in Contracts that a stop leaves the file.
- [Edge cases / one-run arguments] A spilled `one` run sends its `args` as given. `splitArgs()` accepts absolute paths below the root (template `check-slot.mjs:212`). An absolute laptop path does not exist on the worker, so the worker's wrapper exits 2 (`one: give at least one test file`), and the branch suite saves "ended with exit 2" (`branch-suite.mjs:349`). Suggestion: offer only when no argument is an absolute path, or make path arguments root-relative before the offer, and add one test.
- [Hard rule / background git lock] `spillable()` runs `git status --porcelain` in any worktree that has a clean tree, which can be a pipeline worktree while an agent works in it. Plain `git status` refreshes the index and can take `index.lock` (apps/dashboard/AGENTS.md, "A background git check takes no lock"). Suggestion: `git --no-optional-locks status --porcelain`.
- [Pattern / core scripts] Core template scripts import `process` and `console` explicitly, and a test checks each one (`test/bootstrap-project-pipeline-skill.test.mjs:334-345`). The plan does not add `check-slot-remote.mjs` to that list. Suggestion: add `['check-slot-remote.mjs', ['process']]` (or what it uses), and add that test file to How to verify.
- [Tests / gaps] The routes test has no case for `POST /api/workers/cancel` (a cancelled job gives 410 to the worker's beat through the route) or for `GET /api/workers`. Suggestion: add one case each.
- [Edge cases / clean tree] A full run that leaves untracked files in the suite worktree makes the next flaky check "dirty", so it does not spill. This is safe but quietly lowers the spill rate. Suggestion: name it in the docs part as a limit of plan 1.

### Edge cases the plan should address

- A confirm whose answer is lost while the coordinator gave the job: there must be no second local ticket and no unread remote run (blocking item 1, concern 2).
- A dashboard restart while a job runs: the wrapper treats 404 as lost, and the worker must also stop on the 404 beat.
- A `remote.json` left after the dashboard stopped, or after `bind` was removed.
- A `one` run with absolute file arguments.
- A done body over 5 MB after JSON escaping.
- A worker job folder below a symlinked path (`/var` → `/private/var`).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Checked: `main()`, `giveBack()`, `withLineLock()`, `enqueue()`, the gone path at `:1119-1160`, `DONE_RE`/`doneLine` at `:897-898` (`DONE_RE` is not exported), `waitFor()`, `budgetOf`/`poolDirOf` (exported), `core/test-line.mjs` `poolDir`, `featureRoutes`/`FEATURES`, `PORT` in `CTX` (`server.mjs:525`), `crossSiteReason` (`:215`), `cleanEntry`/`resolveProject`, render `walk()` (`:1174`, copies all of `templates/core`), `installIn`/`stack.installCmd` (`branch-suite.mjs:318-334`), `normalizeFailed`. `check-slot.mjs` has 1213 lines.
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `cleanEntry`/`resolveProject` in `settings/routes.mjs`, `project-state.mjs`, `core/groups.mjs`. Only a key is added, and no test compares the whole object.)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (403 on the main port is the owner's first try, as the Harness constraints say; cancel and `GET /api/workers` have no route test; no test of a lost confirm answer)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the routes and worker tests do not isolate the pool folder and the worker home)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. Every command is a `check-slot.mjs` row, allowed by `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`), and no deny rule matches. `npm test` runs `apps/*/test/*.test.mjs`, `test/*.test.mjs` and `apps/dashboard/features/*/*.test.mjs`, so it runs the new files.

```
Update the plan at .plans/20261213-231135-test-workers-coordinator.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Steps 4 and 5, add a part state between "withdraw() gave true" and "confirm answered" (for example `confirming`). The gone scan, the run start and ticketsAhead() skip it. The loop end condition counts it. A signal and a pool failure cancel it as they cancel `remote`. Add a test to test/check-slot-remote.test.mjs: the fake drops the first confirm answer, the next confirm gives `given`, no second ticket of the part is in the line, and the part does not run locally. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1121-1126 and :1152-1159, the gone path puts a `wait` part with no ticket file in the line again)
2. In the Tests section, state that every routes-test-workers.test.mjs ctx has ENV.CHECK_SLOT_DIR and CENTRAL set to temp folders, that the featureRoutes([entry], ctx) case has no workers.json (or uses a free port), and that apps/test-worker/test/worker.test.mjs passes --home <temp folder>. (evidence: check-slot.mjs:134-136, poolDirOf falls back to the real ~/.cache/claude-check-slots; step 8 close deletes remote.json; step 10 deletes <home>/jobs/* at start)

SHOULD FIX:
1. In step 2, state that check-slot-remote.mjs does not import check-slot.mjs: it keeps its own copy of the done-line regex, and a test checks that the two regex texts are the same. A static import back into the entry module, which is waiting on its top-level await, gives a deadlock. (evidence: check-slot.mjs:898 DONE_RE is not exported; :1205 top-level await main())
2. In step 4, call cancelJob() before the enqueue when confirm gave null for 10 s. (evidence: plan step 4)
3. In step 5, cancel `remote` parts on a lasting pool error too. (evidence: check-slot.mjs:1180-1182)
4. In step 11, the worker also stops the job's process group on a 404 beat (the book is empty after a dashboard restart). (evidence: plan Contracts, the job answer 404 = lost)
5. In step 11, send realpathSync(<job folder>) as `root`. (evidence: check-slot.mjs:948 uses git rev-parse --show-toplevel; suite-mark.mjs:800-810 compares real paths)
6. In steps 7 and 11, make the 5 MB body limit fit the 4 MB output after JSON escaping, or cut by the encoded size. (evidence: plan step 7 and step 11)
7. In step 8 and Contracts: at start with no bind, delete a remote.json that is left; close deletes only a file this process wrote; state that a stop leaves the file (server.mjs has no shutdown hook). (evidence: apps/dashboard/server.mjs has no process.on or close; apps/dashboard/bin/restart.mjs:65 kickstart -k)
8. In step 4 (and spillable), do not offer a part whose args hold an absolute path (or make path arguments root-relative), and add one wrapper test. (evidence: check-slot.mjs:212 splitArgs accepts absolute paths; branch-suite.mjs:349)
9. In step 2, run the clean-tree check as `git --no-optional-locks status --porcelain`. (evidence: apps/dashboard/AGENTS.md "A background git check takes no lock")
10. Add check-slot-remote.mjs to the explicit process/console import test, and add that test file to How to verify. (evidence: test/bootstrap-project-pipeline-skill.test.mjs:334-345)
11. Add routes tests for POST /api/workers/cancel and GET /api/workers. (evidence: plan Tests, routes-test-workers.test.mjs list)

ADD THESE EDGE CASES:
- A confirm whose answer is lost while the coordinator gave the job (no second local ticket, no unread remote run).
- A dashboard restart while a job runs (the wrapper treats 404 as lost; the worker stops on the 404 beat).
- A remote.json left after a stop or after bind was removed.
- A `one` run with absolute file arguments.
- A done body over 5 MB after JSON escaping.
- A worker job folder below a symlinked path.

Do not change anything the validation did not flag.
```
