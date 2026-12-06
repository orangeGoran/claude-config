# Plan: The watcher test file removes the projects it registers

- **Base**: main
- **Parent**: .plans/20261206-114057-parallel-runs-parent.md
- **Tickets**: orangegoran/claude-config#58
- **Sprint**: pipeline-speed

## Goal

Plan 3 of the parent plan ("The file with the most CPU"). The cost table of plan 1 (`scripts/test-cost.mjs`) puts `apps/dashboard/test/conductor.test.mjs` first, and `apps/dashboard/test/watcher.test.mjs` second. Plan 2 (#57, running) and plan 5 (#69) already take the conductor file, so this plan takes the next file: `watcher.test.mjs` (615 CPU s, 1,533 s wall, 0.4 cores).

The cause in `watcher.test.mjs`: 4 projects stay registered in the main HOME from the start of the file to the end. The first test registers `api1` and `web1`, the test "a failed auto-start is reported …" registers `api7` and `web7`, and no test removes them. They stay on purpose until the test "a restart keeps the state: no repeated events or launches, and started plans show no waits" (it reads `api1`, `web1` and `web7`). That test is test 36 of 184, so 148 tests come after it (its place: a `node -e` count of the `^test('` lines of the file up to its name; 184 from the TAP run below). After that test, nothing reads them, but each watcher tick of the main server still reads the PR lists of each registered project: usually 2 reads (`listPrs()` through `refreshPrList()`, and `readUpdatedPrs()` in `watchProject()`, both in `apps/dashboard/server.mjs`; a refresh that is still running is reused). Each read starts the fake `gh` (a Node process), and `settle()` asks for a tick every 100 ms. In the measured run, these 4 projects made 4,412 of 7,584 fake `gh` calls (58 %) by test 175 of 184.

The fix is in the test file only. After the restart test, the 4 projects leave the registry. A last test checks that the main HOME has no project left, so a test that leaks a project later fails. A new rule in `apps/dashboard/AGENTS.md` says that a server test removes the projects it registers.

Example, end to end (made-up values are the test's own). The test "mute: a muted project gets events but no notification" (about 33 tests after the restart test):

1. Today: the main registry holds `api1`, `web1`, `api7`, `web7` and `mu-web`. Each `settle()` check asks for one tick. Each tick usually starts 2 fake `gh` processes for each of the 5 projects (10 Node starts, about 0.04 CPU s each: `/usr/bin/time -p node -e "require('fs')"` → user 0.03 + sys 0.01), and `watchProject()` runs 5 times.
2. New: the registry holds only `mu-web`. Each tick usually starts 2 fake `gh` processes, and `watchProject()` runs once. The test asserts the same things.
3. At the end of the file, the new last test reads `pipeline-projects.json` of the main HOME: `[]`. When a test forgets `unregister()`, the list is not empty, and the test names the project.

## Context

- Parent plan sections: Goal, Findings, Plans item 3 (and item 5, the same cause in the conductor file).
- Decisions taken for this plan: see "Decisions taken for the owner" below.
- Open decisions this plan does not take: the two open decisions of parent plan 4 (check slots).

### Measured cost table (2026-12-06, `main` at 85ceeff)

Command: `node scripts/test-cost.mjs <files>`, in two batches, one file at a time (the full run in one call stopped at the 1-hour limit of the background tool and printed nothing; the script prints only at the end). The machine had 3 other pipeline runs at the same time: load average 29 at the start and 45–47 later, on 14 cores (`uptime`, in the planning chat). Wall times are high from that load; CPU time is the rank.

| file | wall s | CPU s | cores | pass | fail |
| --- | ---: | ---: | ---: | ---: | ---: |
| apps/dashboard/test/conductor.test.mjs | 2009.91 | 1546.03 | 0.8 | 117 | 1 |
| apps/dashboard/test/watcher.test.mjs | 1532.51 | 614.79 | 0.4 | 184 | 0 |
| test/bootstrap-upgrade-run.test.mjs | 735.00 | 317.53 | 0.4 | 101 | 0 |
| test/bootstrap-project.test.mjs | 218.10 | 118.60 | 0.5 | 173 | 0 |
| test/handoff-pilot.test.mjs | 129.07 | 72.46 | 0.6 | 43 | 0 |
| test/bootstrap-collect-run.test.mjs | 84.26 | 33.91 | 0.4 | 25 | 0 |
| apps/dashboard/test/dashboard.test.mjs | 130.47 | 25.47 | 0.2 | 206 | 0 |
| apps/scout/test/scout.test.mjs | 17.51 | 3.55 | 0.2 | 22 | 0 |
| test/browser-usability-profile.test.mjs | 5.92 | 3.55 | 0.6 | 24 | 0 |
| test/test-cost.test.mjs | 3.07 | 2.01 | 0.7 | 14 | 0 |
| apps/dashboard/test/insights.test.mjs | 5.36 | 1.03 | 0.2 | 47 | 0 |
| 25 other files | 13.08 (sum) | 5.41 (sum) | — | — | 0 |

The 25 other files are each under 1 CPU s: `test/launcher-deny.test.mjs` 0.91, `test/browser-usability-qa-icon.test.mjs` 0.65, `test/artifact-copies.test.mjs` 0.58, `test/setup-paths.test.mjs` 0.54, and 21 files from 0.11 to 0.25.

Batch 1: `node scripts/test-cost.mjs test/bootstrap-project.test.mjs apps/dashboard/test/dashboard.test.mjs apps/dashboard/test/conductor.test.mjs apps/dashboard/test/watcher.test.mjs` (total 3890.99 s wall, 2304.89 CPU s; the conductor failure is from the load, see #57). Batch 2: the other 32 files (total 994.48 s wall, 439.77 CPU s).

### Where the CPU of `watcher.test.mjs` goes

- A second run with TAP output (`node --test --test-timeout=600000 --test-reporter=tap --test-reporter-destination=<file> apps/dashboard/test/watcher.test.mjs`): 184 pass, 0 fail, 1,616 s. No single test stands out. The 81 first tests took 496 s together; the slowest one took 27 s ("cross-repo tickets: the watcher reads needs-triage issues …"), and 25 tests took 8–27 s each. The cost is the same in each test: the ticks that `settle()` asks for (`grep -c "settle(" apps/dashboard/test/watcher.test.mjs` → 258).
- The registered projects of the main HOME, read every 2 minutes during that run (a shell loop that ran `node -e "console.log(require('<temp>/home/.claude/pipeline-projects.json').projects.length)"` on the temp HOME of the run, `plans-watch-test-*`): 4 to 6 the whole time, never 0. At test 175 the list was exactly `api1`, `web1`, `api7`, `web7`.
- The fake `gh` writes each call to `calls.log` in its folder of each repo (`FAKE_GH` in the test file). Counted with a `node -e` one-liner that adds the line counts of `<temp>/gh/*/calls.log`: at test 145, 6,041 calls in total, 4,020 for `api1` + `web1` + `api7` + `web7` (67 %); at test 175, 7,584 calls in total, 4,412 for the 4 (58 %; the later sections mostly use servers with their own HOMEs). `after()` deletes the temp folder, so these counts exist only in this plan; the run measures the CPU again (steps 1 and 4). The calls of `api1`: 315 × `pulls?state=all&sort=created…` (`listPrs()`), 304 × `pulls?state=all&sort=updated…` (`readUpdatedPrs()`), 5 × `pulls/7`.
- The other tests remove their projects: with `unregister([...])` (often in a `finally`), or by writing back the registry text they read first (`oldText`, for example "mute: POST /api/mute sets and clears mute, …"). Projects of their own HOMEs (`api25`, `api26`, `dash`, `q-gap`, `q-off`, `tk-*`) do not reach the main server.

## Decisions taken for the owner

- **The target is `watcher.test.mjs`, not `conductor.test.mjs`.** The conductor file is first in the table, but plan 2 (#57, running) changes it now, and plan 5 (#69) already plans its cleanup of the same cause. — Reason: the request says to pick the next file when the conductor file comes first; no running plan edits `watcher.test.mjs` (`grep -l -r --exclude-dir=done --exclude-dir=.validations --exclude-dir=auto-runs "watcher.test.mjs" .plans`: `20261206-155243-dashboard-server-context`, `20261206-160714-dashboard-routes-sprints`, `20261206-210252-dashboard-routes-github` and `20261206-151431-server-tests-on-ticks` only run or read it), so this plan has no `Waits for` line. Issue #69 (`gh issue view 69`) plans the same cleanup for `world()` in `conductor.test.mjs`, after #57.
- **Remove the 4 projects after the restart test; do not move tests.** — Reason: the restart test reads the events and plans of `api1`, `web1` and `web7`, so they must live until then. The restart test is test 36; moving it up would change the order of about 30 tests. The 4 projects cost ticks in the 35 tests before it, and they are fewer than the 148 tests after it.
- **A last test checks that the main HOME holds no project.** It reads `pipeline-projects.json` with `JSON.parse(readFileSync(regFile(), 'utf8'))`, not with `registry()`, because `registry()` gives `[]` when the file is missing or broken. — Reason: it fails on the next leak of a project, with the project's name; a check of a count of `gh` calls or of the CPU time would depend on the machine.
- **Tests that remove their projects at the end of the body (not in a `finally`) stay as they are.** When such a test fails, the new last test also fails and names its projects; that is a follow-on failure, not a leak. — Reason: moving about 100 `unregister()` calls into `finally` blocks is a large change with no CPU effect when the tests pass.
- **The load average is not recorded in the run.** `uptime` has no allow rule for a headless run; `test-cost.mjs` prints `cores available`. — Reason: no new allow rule for one number; the run report writes "load average: not measured" next to the rows.
- **No change to the server, the fake `gh` or `settle()`.** A cheaper fake `gh` (a shell script) cannot parse JSON or page the lists with no Node; a fake `gh` inside the server would make the tests skip the real `execFile('gh', …)` path. — Reason: the leak is the clear cause and the fix is small; the "after" row shows what is left for a later plan.

## Hard rules

- **Restart after dashboard changes:** not needed. The plan changes only a test file, `apps/dashboard/AGENTS.md`, docs and plan files; `apps/dashboard/server.mjs` and `apps/dashboard/page/` do not change.
- **No npm dependencies:** the test keeps its Node built-in imports; `package.json` does not change.
- **Public repo: no private data:** the test keeps its made-up repo names (`api1`, `web1`, `api7`, `web7`) and `example.test` values. The measured table holds repo-relative paths only.
- **Global rules affect every project:** not touched. No change to the root `CLAUDE.md` or `skills/`.
- **Never stop processes by name:** no new process stop. The test stops its servers with `stop(child)` as today; the existing `pkill -f <socket path>` in `after()` is not in this change.
- **Tests for logic changes:** no server or script logic changes. The new last test guards the change (revert check in Tests).
- **Docs: current state only:** one new rule line in `apps/dashboard/AGENTS.md`, one line in `docs/roadmap.md` and the parent plan item, in simple English, with no history.

## Contracts

None. No route, field, env variable or file format changes.

## Reference implementation

- Closest existing pattern: the tests of `watcher.test.mjs` that end with `} finally { unregister([...]); }`, for example "mute: a muted project gets events but no notification" (`} finally { unregister(['mu-web']); }`) and "an old PR and a reused branch: each merge and close is one event, …", which calls `unregister(['api3', 'web3']);` at its end.
- Files read end to end: `apps/dashboard/test/watcher.test.mjs` → the harness (`envFor()`, `startServer()`, `stop()`, `until()`, `tick()`, `ticks()`, `settle()`, `quiet()`, `regFile()`, `registry()`, `register()`, `unregister()`, `ghData()`, `setPrs()`, `makeRepo()`, `restartMain()`, `before()`, `after()`, the `FAKE_GH` text), the first test "a merge starts the waiting plan once, …", "a failed auto-start is reported with redacted text …", the events test before the restart test, "a restart keeps the state: …", the Settings tests that restore `oldText` ("group ledger: Settings keep the group in lower case …", "contracts jump: Settings keep the good submodule paths …", "mute: POST /api/mute sets and clears mute, …", "PR update: Settings keep autoUpdatePrs false and drop true"), and the "tick on demand" section (`tickServer()`, `metWorld()`); `apps/dashboard/server.mjs` → `watchTick()`, `watchProject()` (step 1), `refreshPrList()`, `listPrs()`, `readUpdatedPrs()`, `gh()`, `runTestTick()`; `.plans/done/20261206-114058-tick-on-demand.md`; `scripts/test-cost.mjs`; issue #69 (the same cause in `conductor.test.mjs`).
- Mirror: `} finally { unregister(['mu-web']); }` → `} finally { unregister(['api1', 'web1', 'api7', 'web7']); }` in the restart test.
- Deviations: the new last test reads the registry of the main HOME as a whole; no test does that today — it is the guard of this change, and no helper exists for it.

## Affected files

- `apps/dashboard/test/watcher.test.mjs` — modified: the test "a restart keeps the state: …" removes `api1`, `web1`, `api7`, `web7` in a `finally`; a new last test checks that the main HOME holds no project.
- `apps/dashboard/AGENTS.md` — modified: one new rule line "**A server test removes the projects it registers.**" (plan 2, #57, changes the line two lines above it; a merge conflict is possible, `/merge-parent` resolves it).
- `docs/roadmap.md` — modified: the "Parallel runs" line gives the current state of every plan of the parent plan, with plan 3 built.
- `.plans/20261206-114057-parallel-runs-parent.md` — modified: Plans item 3 points at `.plans/done/20261206-233355-watcher-test-projects-cleanup.md` and says "(built)".
- `changelog.d/20261206-watcher-test-projects-cleanup.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The new test is a top-level `test()` of `watcher.test.mjs`, which is already in the `npm test` glob `apps/*/test/*.test.mjs` (`package.json` → `scripts.test`).

## Breaking changes

None. No production code changes. No other file imports the helpers of `watcher.test.mjs`. After the restart test, no test reads `api1`, `web1`, `api7` or `web7` (`grep -n -E "'(api1|web1|api7|web7)'" apps/dashboard/test/watcher.test.mjs`: the last match is in the restart test). Tests that count projects read `registry()` at their start (`earlier`, `oldText`), so they do not depend on the 4 projects.

## Steps

1. **Baseline.** Run `node scripts/test-cost.mjs apps/dashboard/test/watcher.test.mjs` in the background (Bash `run_in_background: true`, timeout 7200000) and wait for its notification. The file is not changed yet. Write its row and `cores available` into the run report as "before", with "load average: not measured".
2. `apps/dashboard/test/watcher.test.mjs` → the test "a restart keeps the state: no repeated events or launches, and started plans show no waits": wrap its body after `const count = …` in `try { … } finally { unregister(['api1', 'web1', 'api7', 'web7']); }`, with the comment "the last test that reads them: the main watcher reads every registered project on each tick". Then run `grep -n -E "'(api1|web1|api7|web7)'" apps/dashboard/test/watcher.test.mjs` and check that no match is below this test. A match below it → stop and report BLOCKED (a later test needs a project; the plan is wrong).
3. `apps/dashboard/test/watcher.test.mjs` → add a new test as the last test of the file (after the "tick on demand" section): `test('the main HOME holds no project at the end: each test removes the projects it registers', …)`, which reads the file with no fallback: `const projects = JSON.parse(readFileSync(regFile(), 'utf8')).projects;` (a missing or broken file throws, and the test fails), then `assert.ok(Array.isArray(projects), 'the registry has a projects list')` and `assert.deepEqual(projects.map((e) => e.name), [], 'a test left these projects in the main HOME')`. `readFileSync` and `regFile()` are already in the file. `node:test` runs the top-level tests of a file one after another in file order, so this test runs after every other test of the file.
4. Run `node scripts/test-cost.mjs apps/dashboard/test/watcher.test.mjs` in the background and wait for its notification. The run counts as passed only when all of these are true: the command exits 0, the row's `why` column is empty (no spawn error, signal, missing time output or missing test counts; `rowOf()` in `scripts/test-cost.mjs`), and `pass` is 185 or more (184 today plus the new last test) with `fail` 0. Write its row and `cores available` into the run report as "after", next to "before", with "load average: not measured", and the CPU change in percent. Passed → go to step 6.
5. Only when step 4 did not pass: run the whole file in file order with `node --test apps/dashboard/test/watcher.test.mjs` in the background, to get the names of the failed tests (test-cost prints only counts). Never run one test alone to find a cause: many tests read the state of earlier tests (for example "/api/events: oldest first …" reads the `web1` events of the first test). Sort each failure:
   - The new last test names a project that no failed test removes at the end of its body → a leak. Add `unregister([<name>])` (in a `finally`) to the test that registers it.
   - The new last test names only projects that a failed test removes at the end of its body → a follow-on failure of that test. Do not change that test for it.
   - A failure whose message or test reads `api1`, `web1`, `api7`, `web7` or the registry → this change caused it. Fix it.
   - Any other failed test: run the whole file once more (`node --test apps/dashboard/test/watcher.test.mjs`, background). It fails again → treat it as a real failure: fix it when this change caused it, else stop and report BLOCKED with the test name and its message. It passes → a failure from the load: write its name under Open items of the run report.
   After the fixes, run step 4 again once. The plan is done only when step 4 passes, or the run report names each load failure under Open items.
6. `apps/dashboard/AGENTS.md` → add one new rule line right after the line "**Run the server test files one at a time.** …": "- **A server test removes the projects it registers.** The watcher of a test server reads the PR lists of every project of its registry on each tick (each read starts `gh`), so a project that a test leaves costs CPU in every later test. Remove it with `unregister()` in a `finally`, or write back the registry text that the test read first. Example: the last test of `test/watcher.test.mjs` checks that the main HOME holds no project."
7. `docs/roadmap.md` → the "Parallel runs" line: write the current state of every plan of the parent plan, as its Plans list says at that time (for example "plans 1 and 3 are built; plan 2 runs; plans 4 and 5 are written" — take each state from the parent plan and `.plans/done/`, never from this example). Name plan 3 as the watcher test file that removes the projects it registers, `.plans/done/20261206-233355-watcher-test-projects-cleanup.md`. The line says "Four plans" on `main` at 3473fd5; write the number of items of the parent's Plans list at that time. In `.plans/20261206-114057-parallel-runs-parent.md` → Plans item 3, write the item in full, whatever text it has at that time: "**The file with the most CPU** (built) — `.plans/done/20261206-233355-watcher-test-projects-cleanup.md` (#58). `apps/dashboard/test/watcher.test.mjs` removes the 4 projects that stayed registered after their last test, and its last test checks that the main HOME holds no project." (the pipeline moves the plan to `.plans/done/`). Change no other item.
8. Release note: run `/changelog-entry` (`changelog.d/20261206-watcher-test-projects-cleanup.yaml`, `kind: performance`, `audience: internal`, `scope: dashboard`).

## Tests

### Unit tests

None: no logic changes.

### End-to-end tests

- Every existing test of `watcher.test.mjs` passes, with the same assertions (step 4: exit 0, empty `why`, `fail` 0; step 5 names and sorts any failure with whole-file runs in file order).
- New last test "the main HOME holds no project at the end: …": the registry file of the main HOME holds `projects: []` after all tests; a missing or broken registry file fails the test (no `registry()` fallback). Revert check: remove the `finally { unregister([...]) }` of step 2 → the test fails and names `api1`, `web1`, `api7`, `web7`. Second revert check: remove `unregister(['mu-web'])` from the `finally` of "mute: a muted project gets events but no notification" → the test fails and names `mu-web`.
- Load: the "after" row of step 4 next to the "before" row of step 1, one test file at a time as `apps/dashboard/AGENTS.md` requires.

### Harness constraints

- The CPU time of a file depends on the machine and its load; the plan records it in the run report and makes no test of it. The new last test checks the cause (projects left in the registry), not the time.
- The fake `gh` calls are counted only in the temp folder of a run, which `after()` deletes; the plan does not keep a count.

### AI output

None.

## Browser test

None — no page change (only a test file, one rule line, docs and plan files).

## How to verify

```bash
node --test apps/dashboard/test/watcher.test.mjs
node scripts/test-cost.mjs apps/dashboard/test/watcher.test.mjs
npm test
node .claude/scripts/changelog-validate.mjs --base origin/main
```
