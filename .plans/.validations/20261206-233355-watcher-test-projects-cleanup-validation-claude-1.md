**Validation round:** 1

## Plan validation: 20261206-233355-watcher-test-projects-cleanup.md

**Verdict:** APPROVE WITH CHANGES

The core claim holds. After "a restart keeps the state: …" (test 36 of 184, `apps/dashboard/test/watcher.test.mjs:1099`), no test reads `api1`, `web1`, `api7` or `web7`. Every other test that writes the main HOME registry removes its projects or writes back `oldText`, so the new last test can pass. One blocking item: the steps call `uptime`, and no allow rule matches it in a headless run.

### Blocking issues

- [Commands / headless allow rule] Steps 1 and 5 tell the run to record "the load average (`uptime`)". No allow rule matches `uptime`. It is not in `.claude/settings.json` `permissions.allow` (lines 4-49), not in `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:71`), and not in the fixed rules of `write_run_settings()` (`auto-pipeline.sh:322-330`). `scripts/test-cost.mjs` prints `cores available` (`scripts/test-cost.mjs:179`) but no load average. — The headless run stops as BLOCKED at step 1 (the owner's `.claude/settings.local.json` and user settings are not readable here, so a rule there is not verified). — Fix: drop `uptime` from steps 1 and 5, and record only the `cores available` line and the time of day; or say "load average: not measured in the run". Do not add a new allow rule: that is out of scope.

### Non-blocking concerns

- [Discrepancy] The Example says the test "mute: a muted project gets events but no notification" is "about 100 tests after the restart test". The restart test is test 36 and the mute test is test 72 (`awk` count of `test(` lines; the `sprints:` loop at line 5434 makes 2 tests from 1 line, 183 lines → 184 tests). That is 36 tests after. — Fix the number.
- [Discrepancy] The second decision says "fewer than the 160 tests after it". There are 148 (184 − 36). It also says moving the restart test "would change the order of about 25 tests": 30 tests lie between "a failed auto-start …" (test 5, line 398) and the restart test (test 36). — Fix both numbers or say how they were counted.
- [Estimates vs measurements] "4,020 of 6,041 fake `gh` calls" and "315 × / 304 × / 5 ×" were "counted with a Node one-liner", but the one-liner is not given. The two-minute registry reads ("4 to 6 the whole time") also have no command. — Write the exact command, or mark these as one-off measurements that cannot be repeated (the temp folder is deleted in `after()`).
- [Cascade failure] Many tests call `unregister()` at the end of the body, not in a `finally`. Examples: `watcher.test.mjs:342-352` (`api3`, `web3`), `:358-370`, `:1742`, `:1776`, `:3484`. When such a test fails from load, its projects stay, and the new last test also fails and names them. Step 4 then tells the run to "add `unregister([<name>])` (in a `finally`) to the test that registers it". That widens scope with every load failure. — In step 4, say: when the last test names projects of a test that failed in the same run, it is a follow-on failure and not a leak. Fix the first failure only.
- [Test strength] `registry()` gives `[]` when the file is missing or broken (`watcher.test.mjs:192`, `catch { return []; }`). The new last test then passes even when a test broke the registry file. — Let the new test read `regFile()` with `JSON.parse(readFileSync(...))` directly, so a broken file fails it.
- [Scope / cost] Step 4 (`node --test …watcher.test.mjs`) and step 5 (`node scripts/test-cost.mjs …watcher.test.mjs`) both run the whole file (~25 min wall each, as measured). `test-cost.mjs` reports pass and fail per file (`scripts/test-cost.mjs:174`). — Use the step 5 run as the pass/fail check, or say why both runs are needed. The plan is about saving CPU, so it should not spend about 10 CPU-min more than it needs.
- [Docs: current state] `docs/roadmap.md:38` says "Four plans; … plans 2 to 4 are not written yet". That is already out of date: plans 2, 3 and 4 have files, and the parent lists plan 5. Step 7 says "Keep the text of the other plans as it is at that time". That would leave a line that is wrong about the current state. — Let step 7 rewrite that line to the current state of all plans (the count, and which plans are written or built), as `parallel-runs-parent.md:30-34` shows them.
- [Decision evidence] The "no running plan edits `watcher.test.mjs`" list leaves out `.plans/20261206-210252-dashboard-routes-github.md`. It also only runs the file (lines 137, 195), so the conclusion holds. — Add it to the list.
- [Merge risk] Plan 2 (`20261206-151431-server-tests-on-ticks`) changes the "Watcher tests ask for ticks" line of `apps/dashboard/AGENTS.md`. Step 6 adds a line after "Run the server test files one at a time", which is the line after it. The two edits are one line apart, so a merge conflict is possible but unlikely. — Note it, or add the new rule after a line further down.

### Edge cases the plan should address

- A test that failed earlier in the same run leaves its projects, so the last test fails as a follow-on. Step 4 must not treat that as a new leak (see above).
- A broken or missing registry file makes `registry()` give `[]`, so the guard passes when it should fail (see above).
- The restart test fails before its asserts end (for example, `restartMain()` times out). The `finally` still removes the 4 projects. That is correct; state it so a reviewer does not move the `unregister` out of the `finally`.
- Runs that load the machine: `runningNow()` callers (`watcher.test.mjs:508, 3701, 3897, 3938, 4180, 4198`) read a base at their start, so fewer projects do not change their result. This is checked; no action needed.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (helpers at `watcher.test.mjs:155-263`; `listPrs` `server.mjs:2791`, `refreshPrList` `:2822`, `readUpdatedPrs` `:3870`, `watchProject` `:4249`, `watchTick` `:4524`, `runTestTick` `:5155`, `gh` `:2747`; `grep -c "settle("` → 258; 184 tests). The counts "about 100" and "160" are wrong (non-blocking).
- [x] Reference implementation mirrored, deviations justified (`} finally { unregister(['mu-web']); }` at `:2394`; `unregister(['api3', 'web3'])` at `:352`).
- [x] Breaking changes for changed symbols listed (consumer search done): no production symbol changes. No test after line 1115 reads `api1`, `web1`, `api7` or `web7` (grep for the bare names, quoted or not: the last match is `:1115`; `:1030` is `web27` with the text "api1 PR #7 merged", which reads no project).
- [x] Wiring & registration matches the code: a top-level `test()` in the `npm test` glob (`package.json` `scripts.test`).
- [x] Scope stays inside the goal; no open decision is taken silently (the open decisions of plan 4 are not touched).
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: N/A, no endpoint.
- [x] Restart after dashboard changes respected (no `server.mjs` or `page/` change).
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected.
- [x] Global rules affect every project respected.
- [x] Never stop processes by name respected (no new stop; the existing `pkill -f <socket path>` in `after()` is unchanged).
- [x] Tests for logic changes respected (no logic change; the guard test and the revert checks are given).
- [ ] Docs: current state only respected (the roadmap line stays out of date, non-blocking).
- [x] Contracts respected (none).
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. The "How to verify" commands all have rules (`Bash(node --test*)`, `Bash(node scripts/test-cost.mjs*)`, `Bash(npm test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`), but `uptime` in steps 1 and 5 has none (blocking).

Main HOME registry audit (every `register(`, `unregister(`, `oldText` and direct `writeFileSync(regFile…)` in the file): each main-HOME registration has a matching `unregister` or `oldText` restore. Checked: `goRepo`/`pushRepo` names (`go1`–`go8`, `gop`, `gos`, `gp1`–`gp11b`), `prWorld` (`unregister([w.name])` in each test), `cr-*` (`unregister(names)`), and `cj5-*` (re-registered `cj5-bad` is covered). Own-HOME servers (`home-off`, `home-two`, `home-stale`, `own`, `own-wt`, `home-gap*`, `home-noqueue`, `home-qoff`, the fleet `<prefix>-home`, the tick `<prefix>-home`) do not touch the main registry. The server writes the registry only through `saveLaunchers`, `saveMute`, `addProject` (`/api/add-project`, not called by this file) and the Settings save, and the Settings tests restore `oldText`. Not verified by a run: the full file was not run (by the briefing).

Test order: the file already depends on file-order execution of top-level tests (the restart test reads the state of tests 1 and 5), and `package.json` sets no in-file concurrency. The order claim is consistent with the current file; it was not run.

```
Update the plan at .plans/20261206-233355-watcher-test-projects-cleanup.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove `uptime` from steps 1 and 5 (and from the "When the load average of the two runs differs by more than 10" sentence). No allow rule matches it in a headless run. Record the `cores available` line of test-cost.mjs and the time of day, or write "load average: not measured in the run". (evidence: .claude/settings.json:4-49, .claude/scripts/auto-pipeline.sh:71 and :322-330, scripts/test-cost.mjs:179)

SHOULD FIX:
1. In the Example, change "about 100 tests after the restart test" to 36. The restart test is test 36 of 184 and "mute: a muted project gets events but no notification" is test 72. (evidence: apps/dashboard/test/watcher.test.mjs:1099, :2377)
2. In the second decision, change "the 160 tests after it" to 148 and "about 25 tests" to about 30, or give the command that counted them. (evidence: watcher.test.mjs:398, :1099)
3. Give the exact command behind "4,020 of 6,041 fake gh calls", the per-URL counts of api1 and the 2-minute registry reads, or mark them as one-off measurements of a deleted temp folder.
4. In step 4, add: when the new last test names projects of a test that failed in the same run, it is a follow-on failure, not a leak. Fix the first failure only, and do not add unregister() to other tests for it. (evidence: watcher.test.mjs:342-352, :1742, :3484, unregister not in a finally)
5. In step 3, let the new last test read regFile() with JSON.parse(readFileSync(...)) directly, not registry(), so that a missing or broken registry file fails the test. (evidence: watcher.test.mjs:192)
6. Merge steps 4 and 5, or say why the file must run twice. test-cost.mjs already reports pass and fail per file. (evidence: scripts/test-cost.mjs:174)
7. In step 7, rewrite the roadmap "Parallel runs" line to the current state of all plans (count, written, built), not only plan 3. Today it says "Four plans; … plans 2 to 4 are not written yet", which is already wrong. (evidence: docs/roadmap.md:38, .plans/20261206-114057-parallel-runs-parent.md:30-34)
8. Add .plans/20261206-210252-dashboard-routes-github.md to the list of open plans that only run watcher.test.mjs. (evidence: that file :137, :195)

ADD THESE EDGE CASES:
- A test that failed earlier in the same run leaves its projects, and the last test fails as a follow-on.
- A missing or broken registry file must fail the guard, not pass it as [].
- The restart test fails before its end: the finally still removes the 4 projects. Keep the unregister in the finally.

Do not change anything the validation did not flag.
```
