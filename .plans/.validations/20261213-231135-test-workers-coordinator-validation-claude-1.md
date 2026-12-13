**Validation round:** 1

## Plan validation: 20261213-231135-test-workers-coordinator.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Discrepancy / wiring] `testWorkers` never reaches the routes. The plan says the coordinator reads the key "through `ctx.allProjects()`" (Wiring table row "the `testWorkers` registry key") and changes only `cleanEntry()`. — `apps/dashboard/routes/registry.mjs:100` (`allProjects = () => loadRegistry().map(resolveProject)`), `apps/dashboard/routes/registry.mjs:36-65` (`resolveProject()` builds a fixed object: name, client, root, color, short, group, mute, watchSubmodules, autoUpdatePrs, launchers, ... and no other registry key). — Every project from `ctx.allProjects()` has no `testWorkers`, so every offer gets 204 and nothing ever spills. The routes test passes anyway, because it uses a fake `ctx`. — Add `testWorkers: p.testWorkers === true` to `resolveProject()` in step 8. Name it in Affected files and in the Wiring row. Add a test in `apps/dashboard/test/routes-registry.test.mjs` that both `cleanEntry()` and `resolveProject()` keep the key.

- [Wiring] `featureRoutes()` calls each builder with one argument, but the plan's builder has a required second argument with no default `book`. — `apps/dashboard/features/index.mjs:50` (`entry.routes(ctx)`); plan step 7 (`testWorkersRoutes(ctx, { book, start = startWorkerPort })`). The pattern to follow is `apps/dashboard/features/test-line/routes.mjs:38` (`{ suite = branchSuite(ctx, {}), parents = psParents } = {}`). — As written, the destructuring of `undefined` throws at server start. If `= {}` is added, `book` is still `undefined` in the real server, so the first offer gives 500. The fake-ctx tests always pass a book, so neither failure shows up in a test. — Write the signature as `testWorkersRoutes(ctx, { book = makeBook({ now: Date.now }), start = startWorkerPort } = {})`. Add a routes test that calls `testWorkersRoutes(fakeCtx)` with one argument and posts an offer.

- [Logic: the lost path cannot run] Step 4 says "The loop's end condition counts `remote` parts as not waiting; the end waits for their `p.drained`." It also puts the lost path "in the same loop". — The template loop ends at `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1139` (`if (!parts.some((p) => p.state === 'wait') || ctl.signal) break;`). The end waits at `:1183` (`Promise.all(parts.map((p) => p.drained ...))`). — With n = 1 (the claude-config case), the loop breaks at the first poll after the part goes remote. If the worker is then lost, no loop is left to enqueue again, so the wrapper waits on `p.drained` forever, or gets a code from nowhere. That is step 7 of the Goal example and the Tests case "the coordinator answers `lost`". — Keep the loop running while any part is `wait` or `remote`. Say what the remote `p.drained` does on `lost`: it does not resolve; the loop gives the part a new ticket, and the local `runPart()` later sets a new `p.drained`. Make the end wait only after no part is `wait` or `remote`.

- [Breaking change not listed] A consumer copies only the template `check-slot.mjs`, without the new sibling module. — `apps/dashboard/features/test-line/watcher-branch-suite.test.mjs:9` and `:28` (`writeFileSync(path.join(root, '.claude', 'scripts', 'check-slot.mjs'), readFileSync(CHECK_SLOT, 'utf8'))`). — Step 3 adds a relative import `./check-slot-remote.mjs` (Wiring table). If that import is static, the copied wrapper fails with ERR_MODULE_NOT_FOUND, and the branch-suite end-to-end tests break. A project with a partly applied upgrade breaks the same way. — Load the client with a dynamic `import('./check-slot-remote.mjs')` only after a `remote.json` is found. This also matches the Hard rule "no remote.json → the new code does nothing". Or change that test to copy the sibling, and list it under Breaking changes. Either way, add `watcher-branch-suite.test.mjs` to How to verify.

- [Wrong data: the remote done line] The worker sends back the whole output of its own `check-slot.mjs`, and that output ends with `[check-slot] done: exit <n>`. The wrapper prints this output (n = 1 straight to stdout, n > 1 through `p.out` and `printParts()`). — `check-slot.mjs:1212` (the fixed last line), `:910-915` (`doneCode()` takes the last match), `:931-934` (`waitFor()` returns as soon as any done line is in the file). — `check-slot.mjs wait <output file>` can return early with the worker's code. With n > 1, the remote part's output is printed before the later parts and before the summary, so `wait` can return exit 0 while the run ends with 1. — Before the wrapper prints remote output, drop or rewrite every line that matches `DONE_RE`. The worker can also cut its own last done line. Add a test: a remote output that holds `[check-slot] done: exit 0`, and `wait` on the wrapper's output file gives the wrapper's own code.

- [Wrong data: the branch suite's failed-file parse] The remote output names files under the worker's job worktree (`<home>/jobs/<id>/...`). The branch suite maps failed files only when they are under the local suite worktree. — `apps/dashboard/features/test-line/branch-suite.mjs:350-353` → `branch-suite-core.mjs:39-58` (`FAIL_LINES`, including TAP `location: '<abs>:<line>:<col>'`) → `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:781-783` (`normalizeFailed()` returns null for an absolute path outside `root`). — A red branch suite that ran on the Mac mini can give "no failed test file found in the output". Then there is no flaky check and no failed list, and the parent plan names this case ("the branch suite parts and their flaky checks"). Not verified for the spec reporter (its path can be relative), but certain for absolute `location:` and `file://` lines. — Rewrite the job worktree prefix to the local `root` (the offer already carries `root`) before printing, in the wrapper or in the worker. Add a test with an absolute remote path.

### Non-blocking concerns

- [Edge / load] Every POST on the main port clears the shared `/api/state` cache before and after the request (`apps/dashboard/server.mjs:688-689`, `:706`). The plan sends one offer per waiting run per second ("No rate limit"), so with 2–3 waiting runs most page polls build the state again. — Skip the invalidation for `/api/workers/*` paths, or offer only when `GET /api/workers` shows a waiting worker.
- [Untested path] No test sends a real Node `fetch` POST through `server.mjs` to `/api/workers/offer`. The plan's tests use a fake ctx and a fake coordinator, so a refusal by `crossSiteReason()` (`server.mjs:215-225`) would not show up in a test. I expect it passes (Host `127.0.0.1:<port>`, and I believe Node's fetch sends no Origin or `sec-fetch-site`), but this is not verified. — Add one real-server smoke test (a free port, `DASH_WORKER_BIND` unset): `POST /api/workers/offer` gives 204 and not 403.
- [Edge: env inheritance] Test dashboards start with `...process.env` (for example `apps/dashboard/test/dashboard-docs-media.test.mjs:53-56`), and pipeline runs inherit the service env. After step 14 puts `DASH_WORKER_BIND` in the service env, a test dashboard tries the worker port. While the real dashboard restarts, a test dashboard can take the port and write `remote.json` with its own port into the real pool. — Remove `DASH_WORKER_BIND` in the test env helpers, or have the feature refuse it when `NODE_TEST_CONTEXT` is set. A dashboard whose listen failed must never delete `remote.json`.
- [Edge: start order] `featureRoutes()` runs at `server.mjs:538`, before the main `server.listen` at `:727`. Step 7 starts the worker port and writes `remote.json` at build time, so `remote.json` can name a main port that then fails to listen (`:717-725` exits). Also, "deleted when the worker port stops" has no mechanism (features have no stop hook). — Say how the delete happens (for example `process.on('exit')`), and accept the stale case (the wrapper then gets connection refused → no spill).
- [Edge: the worker's beats] Step 10 starts the beats only around the run. A first `git clone` or a slow `git fetch` can take more than 30 s, so the job goes `lost` while the worker is still setting up. If the git calls use `execFileSync`, they block the event loop, and no beat goes out for any job. — Start the beat when the job arrives, and use async git calls in `runJob()`.
- [Edge: a dead long poll] A worker that dies during a long poll still counts as "waits now" for up to 50 s. Offers go to it, and each one becomes `lost` 30 s later. — In `worker-port.mjs`, remove the waiter on `req.on('close')` before a job is handed to it.
- [Edge: free cores of the worker] `free = budget − coresInUse()` does not count a job that was accepted but whose `check-slot.mjs` has not made its tickets yet, so a second job can be accepted and then wait in the worker's line. — Take away the need of jobs that started in the last few seconds.
- [Security / public template] The offer's `origin` is the raw `git remote get-url origin`, which can contain user info (`https://user:token@host/...`). It travels to the worker machine, and step 10 clones from it. — Remove the user info before the offer. Have the worker clone from its own matching `--repo` value, not from the job's origin.
- [Validation] The offer body says only "400 (a bad body)". — Define it: `suite` ∈ {full, e2e, one}, `sha` 40 hex, `part`/`parts`/`need` whole numbers, `args` an array of strings, `root` an absolute path. In the worker, accept only an `id` that matches a fixed pattern before it goes into `<home>/jobs/<id>`. Make a `one` arg that is an absolute path under `root` relative, or do not spill that run.
- [Harness constraints] The wrapper and worker tests run inside the test line, so `CHECK_SLOT_HELD=1` (and maybe `CI`) is in their env, and the wrapper child goes "no line (nested)" and never offers. — State that the child env removes `CHECK_SLOT_HELD`, `CHECK_SLOT_WORKERS` and `CI`, as `test/bootstrap-project-check-slots.test.mjs:22-23` does. The worker should also remove `CHECK_SLOT_HELD` and `CHECK_SLOT_WORKERS` from its job env.
- [Reference pattern] Each template script has a `.selftest.mjs` sibling that is run through the rendered repo (`skills/bootstrap-project/templates/core/dot-claude/scripts/*.selftest.mjs`, `test/bootstrap-project-check-slots.test.mjs:25`). The plan puts the wrapper test only in root `test/check-slot-remote.test.mjs`. — Add a `check-slot-remote.selftest.mjs`, or name this deviation and its reason under Reference implementation.
- [Docs] `docs/plans-dashboard.md` has "## The registry" (line 81) and "## Environment" (line 1203). The new registry key `testWorkers` and the env `DASH_WORKER_BIND` / `DASH_WORKER_PORT` belong there, not only in "Test line". Step 14 should say where `DASH_WORKER_BIND` goes (the `EnvironmentVariables` of the launchd plist) for `npm run restart`.
- [Edge: losing the place in the line] The lost path gets a new ticket at the end of the line, so the part loses its place. — Say that this is accepted for plan 1.
- [Edge: a commit without check-slot] If the job's commit has no `.claude/scripts/check-slot.mjs`, the worker should send done with code 2 and a one-line reason.

### Edge cases the plan should address

- A worker is lost after the wrapper's loop would have ended (n = 1): the part must go back into the line. This is the first blocking item.
- A remote output that contains the worker's own `[check-slot] done:` line: `wait` must read only the wrapper's line.
- A red remote run with absolute failure paths: the branch suite must still find the failed files and run the flaky check.
- The first `git clone` on the worker takes more than 30 s: the job must not become `lost`.
- The worker disconnects during the long poll: no job is handed to it.
- A test dashboard or a pipeline-run dashboard inherits `DASH_WORKER_BIND`: it does not take the worker port and does not write `remote.json` into the real pool.
- The dashboard restarts while a part runs remote: the wrapper gets 404 and treats it as lost (in the plan already). The worker's later `done` gets 404, and the worker then cleans up its job folder.
- An origin URL with user info: it is never sent and never logged.
- The same offer twice in one poll (a slow 2 s timeout, and the next poll sends again): the coordinator may already have handed out the first. Say whether the wrapper cancels a job whose offer answer timed out, or whether an `id` key from the wrapper makes the offer idempotent.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; but `allProjects()` does not carry registry keys as the Wiring row says)
- [ ] Reference implementation mirrored, deviations justified (the builder signature differs from `testLineRoutes`; the selftest pattern is skipped without a reason)
- [ ] Breaking changes for changed symbols listed (consumer search done; `watcher-branch-suite.test.mjs` is missing)
- [ ] Wiring & registration matches the code (`resolveProject()` is missing; there is no default `book`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no tenant model; the token and worker-name checks are covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (only after the dynamic import fix: with a static import, a project with a partial upgrade breaks)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38`; no deny rule matches)

```
Update the plan at .plans/20261213-231135-test-workers-coordinator.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make resolveProject() in apps/dashboard/routes/registry.mjs pass testWorkers (testWorkers: p.testWorkers === true). Add it to step 8, Affected files and the Wiring row. Add a registry test that cleanEntry() and resolveProject() both keep it. (evidence: apps/dashboard/routes/registry.mjs:36-65, :100)
2. Write the builder as testWorkersRoutes(ctx, { book = makeBook({ now: Date.now }), start = startWorkerPort } = {}), because featureRoutes() calls routes(ctx) with one argument. Add a routes test that calls it with ctx only and posts an offer. (evidence: apps/dashboard/features/index.mjs:50; features/test-line/routes.mjs:38)
3. Fix the loop end of step 4: keep the poll loop running while any part is 'wait' or 'remote', so the lost path can enqueue again. Say that a remote p.drained does not resolve on lost (the local runPart() sets a new one), and that the end waits only when no part is wait or remote. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1139, :1183)
4. Load check-slot-remote.mjs with a dynamic import() only after remote.json is found (or update the consumer), list apps/dashboard/features/test-line/watcher-branch-suite.test.mjs under Breaking changes, and add it to How to verify. (evidence: watcher-branch-suite.test.mjs:9, :28)
5. Before the wrapper prints remote output (stdout for n = 1, p.out for n > 1), drop or rewrite each line that matches "[check-slot] done: exit <n>". Add a test that `wait` on the wrapper output gives the wrapper's own code. (evidence: check-slot.mjs:910-915, :931-934, :1212)
6. Rewrite the worker's job worktree path to the local root (the offer carries root) in the remote output, so the branch suite still finds failed files. Add a test with an absolute remote failure path. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:350-353; branch-suite-core.mjs:39-58; templates/core/dot-claude/scripts/suite-mark.mjs:781-783)

SHOULD FIX:
1. Stop each offer POST from clearing the /api/state cache (skip /api/workers/* in the invalidation, or offer only when a worker waits). (evidence: apps/dashboard/server.mjs:688-689, :706)
2. Add one real-server smoke test: a Node fetch POST to /api/workers/offer gives 204, not 403. (evidence: apps/dashboard/server.mjs:215-225)
3. Keep DASH_WORKER_BIND out of test dashboards (the test env helpers, or refuse it under NODE_TEST_CONTEXT). Say how remote.json is deleted, and that a failed listen never deletes it. (evidence: apps/dashboard/test/dashboard-docs-media.test.mjs:53-56; server.mjs:538, :727)
4. In runJob(), start the beat when the job arrives, and use async git calls. (evidence: plan step 10)
5. In worker-port.mjs, remove a waiting long poll on req 'close'. Count jobs that were accepted but not yet in the line when the worker computes free cores.
6. Remove the user info from the offer origin. The worker clones from its own --repo value. Define the offer body validation (suite enum, 40-hex sha, whole numbers, string args, absolute root). Check the job id pattern before it goes into a path. Make absolute `one` args root-relative, or do not spill them.
7. In the Harness constraints, say that the child env removes CHECK_SLOT_HELD, CHECK_SLOT_WORKERS and CI. The worker removes CHECK_SLOT_HELD and CHECK_SLOT_WORKERS from its job env. (evidence: test/bootstrap-project-check-slots.test.mjs:22-23)
8. Add a check-slot-remote.selftest.mjs per the template pattern, or justify the deviation under Reference implementation.
9. Document testWorkers in "The registry" and DASH_WORKER_BIND / DASH_WORKER_PORT in "Environment" of docs/plans-dashboard.md. In step 14, name the launchd plist EnvironmentVariables. (evidence: docs/plans-dashboard.md:81, :1203)

ADD THESE EDGE CASES:
- Worker lost after the loop would have ended (n = 1).
- Remote output that contains the worker's own done line.
- Red remote run with absolute failure paths.
- First clone on the worker takes more than 30 s.
- Worker disconnects during the long poll.
- Test or pipeline dashboards that inherit DASH_WORKER_BIND.
- Dashboard restart during a remote part: the worker's done gets 404 and the worker cleans up.
- Origin URL with user info.
- An offer whose answer timed out but the coordinator handed it out: cancel it, or make the offer idempotent.
- The lost path puts the part at the end of the line (accepted or not).
- A job commit with no .claude/scripts/check-slot.mjs → done code 2.

Do not change anything the validation did not flag.
```
