**Validation round:** 2

## Plan validation: 20261220-102601-main-stays-green.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are correct in substance. I checked resumeWhenFree, the 409 shapes, the until() signatures, stopTree, the doneMaxMs change, the 410 hold and the reflog check against the code. No blocking issue is left. Three should-fix items remain: the gate of FAKE_SUITE does not end on `end` alone, one check-slot sibling still leaks its processes, and one dashboard resume sibling has the same race.

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / Step 8a, Step 9] The FAKE_GATE_DIR gate has two phases. Phase 1 prints a line every 50 ms until `<dir>/quiet` exists; phase 2 waits for `end`. A test that writes only `end` stays in phase 1 until FAKE_GATE_MAX_MS (30 s) runs out. Two places do this:
  - "the real ps" (Step 9: "use FAKE_GATE_DIR and end the suite only after a test-phase status line … was seen") writes only `end`.
  - The finally of each gated test writes `end` "(the suite then exits)". After a wait that failed in phase 1, the suite does not exit at once; it runs 30 s more.
  - Evidence: Step 8(a) of the plan; FAKE_SUITE in `apps/test-worker/test/worker-helpers.mjs` (lines 23-42).
  - Suggestion: phase 1 also ends when `end` exists, and the suite then exits at once. Or Step 9 says that "the real ps" and every finally write `quiet` and then `end`.
- [Consistency sweep / check-slot self-test] The test "signal: SIGTERM stops the suite and its grandchild, exit 143, the ticket is given back" has the same early-failure leak that Step 6(b) fixes in its neighbour test. Its `w` is a `const` inside `try`, and its finally runs only `killPidFile(gc-1)` and `cleanup(r)`. When an assert fails before `w.child.kill('SIGTERM')`, the wrapper and the fake are left. The fake waits for FAKE_WAIT_FILE `never`, so it runs forever, and cleanup() can hit ENOTEMPTY.
  - Evidence: `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs` lines 1409-1430.
  - Suggestion: hoist `w` and use `stopTree(r, [w], [gc + '-1'])` in that finally too.
- [Consistency sweep / resume race] `apps/dashboard/test/dashboard-launch.test.mjs` "resume continues in the mode the run was launched with" has the same race as #399. It resumes `pr-run` (line 91), then resumes `pr-run` again at line 96. Only one other resume and one argsLog wait come between the two. The second resume gets `{ busy: 'resume' }` while the first launcher is still 'starting' (`resumeRun()` in `apps/dashboard/features/launch/routes.mjs` line 158), and `argsLog(root, 3)` then waits for nothing.
  - A file in `apps/dashboard/test/` cannot import `watcher-helpers.mjs` (rule "Code outside a feature folder does not import the feature" in `apps/dashboard/AGENTS.md`).
  - Suggestion: add a local retry helper in that test file or in `test/dashboard-helpers.mjs`, or create a follow-up ticket and name it in Context.
- [Robustness / Step 5] resumeWhenFree() retries every `{ ok: false, output }` answer. That shape also covers `live`, `pr-update` (`PR_UPDATE_BUSY` in `apps/dashboard/server.mjs` line 346) and `stop`/`write`, not only `resume`.
  - On a lasting `live` or `pr-update` refusal, the helper waits the full 60 s. The timeout error of until() then names only `what` (watcher-helpers.mjs lines 110-118), so the server's answer is lost.
  - Suggestion: retry only when `output` is `'a resume of this plan runs now'`, and fail at once on any other answer. Or keep the last answer in a variable and put it in the error after the timeout.
  - Also: Step 5 should say that until() takes `(fn, what, ms)`, so it needs a `what` text, for example `'the resume of <slug> was accepted'`.
- [Risk / Step 6b] stopTree() sends SIGKILL to every pid in the `fake-*.pid` files, also on the success path, where those processes ended long ago. A pid that the system gave to another process since then gets the SIGKILL.
  - Evidence: running() exists at lines 121-128 of the self-test.
  - Suggestion: kill only a pid for which running(pid) is true, so a killed pid is one that still runs. This keeps the "Never stop processes by name" goal: never touch a process the test did not start.
- [Wording / Step 6b] "every file in `r.pids`": `r.pids` is a folder path (repo() line 83), not a list. Say "every `fake-*.pid` file in the folder `r.pids` (readdirSync)".
  - until() of the self-test throws `timeout waiting for <what>` with a fixed `what` (lines 107-113). To report the pids that still run, stopTree must catch that error and throw a new one that names them.
- [Restart rule / Hard rules] The plan says no restart is needed because the service never loads `watcher-helpers.mjs`. That is true: no server or feature module imports it. But the root rule names every change under `apps/dashboard/features/`.
  - Suggestion: keep the reason, and also say that the run report lists "no restart needed (test files only)" under Open items, so the owner sees the deviation.
- [Step 9 "a running job"] Say that FAKE_SLEEP 1500 goes away when FAKE_GATE_DIR is set. Step 8(a) puts the gate after the FAKE_TESTS lines; a FAKE_SLEEP that stays adds a fixed wait.
  - Also give the gate line a fixed text that readProgress() ignores, for example `gate wait`. It must not start with `✔ `, `✖ `, `﹣ `, `ok <n>`, `not ok <n>` or a total line (`apps/test-worker/job-status.mjs` lines 52-71).
- [Header] The Lane line says "12 files". Affected files lists 13 entries, with the changelog entry.
  - Suggestion: give the command that measured the count, or correct it.

### Edge cases the plan should address

- A gated worker test that fails in gate phase 1: the finally must end the suite at once, not after 30 s (see the first concern).
- A resume refused for a reason other than `resume` (`live`, `pr-update`): fail at once and show the answer, not a bare 60 s timeout.
- The stopTree success path, where every pid in the files has already ended: send no signal to a pid that does not run now.
- bootstrap-collect-run: a fixture clone that fails on the first setup() call. The fixture variable must stay unset, so the next test tries again or fails with the same clear error, and after() must not throw on a missing folder. `rmSync` with `force` covers the second point.

### Verified (round 1 fixes)

- resumeWhenFree() placement: watcher-helpers.mjs ends with one `export { … }` list (line 785), so adding the name there fits. watcher-tickets.test.mjs (line 2) and watcher-sprints.test.mjs (line 2) import from that list by name, so each import line must add `resumeWhenFree`.
- until() of watcher-helpers.mjs is `(fn, what, ms = WAIT_MS)`. It catches throws from `fn`, returns the first truthy value and throws on timeout (lines 110-118). Step 5 keeps `assert.fail` outside `fn`, which is correct, because an assert thrown inside `fn` would be swallowed and retried.
- /api/resume answers: `{ ok: false, output }` with status 409 for `busy` (routes.mjs line 710), `ctx.PR_UPDATE_BUSY` = `{ ok: false, output: … }` (server.mjs line 346), and 400 `{ error: 'not a pipeline project' }` (line 707). The busy state comes from `launches` state 'starting', which lasts until the child exits (lines 67, 75-86, 158). The root cause holds.
- watcher-tickets.test.mjs: 2 `eng-web` resumes (lines 56 and 65) and 1 `ct-web` resume (line 26). watcher-sprints.test.mjs resumes `engsp`/`spplan` at line 208.
- check-slot self-test:
  - The fake writes `fake-<shard>.pid` in `FAKE_PIDS_DIR` = `r.pids` (lines 46, 83-87). The grandchild pid file is `${gc}-<shard>`.
  - until() is `(fn, ms, what)`, takes a sync `fn` and does not catch (lines 107-113), so the try/catch of Step 6(c) is needed.
  - running() exists (line 121). readTicket() throws ENOENT on a missing file (line 135).
  - The target test is at lines 1432-1455.
- sendDone() (worker.mjs lines 482-499) awaits each answer and returns when `Date.now() + doneRetryMs > until`. With `doneMaxMs: 3000, doneRetryMs: 50`, a first request of up to about 2.9 s still gets a retry. The refused job of "a done that the coordinator never accepts" (worker.test.mjs lines 384-396) reaches finish() at once, so each case lasts about 3 s.
- The 410 hold:
  - The request timeout is 30 s (`request()` line 421), longer than the 10 s hold.
  - `st.ended` is set only in the finally, after `await finish()` (lines 935-940), so status ticks still print during a held done.
  - With `doneMaxMs: 100` and `doneRetryMs: 100`, sendDone returns 500 after the first answer.
- worker.test.mjs until() is `(ok, ms = 10000)`, gives `ok()` and does not throw (lines 1142-1145). The file has no top-level await, so the `const` is set before the first test runs.
- The reflog check: `git clone` writes `clone: from <absolute source>` as the first HEAD reflog entry of a non-bare clone. `checkout -q -B main` (bootstrap-collect-run.test.mjs line 127) and the commit (line 138) add newer entries. setup() later changes origin (lines 139-142), so the reflog is the right place to read the clone source. I did not run git to confirm the exact text: no temp repo outside `.plans/.validations/` was allowed. The plan's run proves it.
- ENGINE_VALUE_LABELS is exported with the `claude-lean` label (`apps/dashboard/engines.mjs` lines 45-48). The stale assert is at `dashboard-router.test.mjs` line 95, and the import line 16 has only ENGINE_STEPS.
- CORE_SELFTESTS (template `test-line-guard.mjs` lines 39-40) lacks `review-patch`, and the template folder has `review-patch.selftest.mjs`. The end-to-end test that Step 1 extends exists at `test/test-line-guard.test.mjs` line 76.
- How to verify: `Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` are in `.claude/settings.json` `permissions.allow`, and no deny rule matches them. Every test runs through the test line. The `grep`, `diff` and `cmp` checks are hand steps of the owner (Steps 2 and 7).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [ ] Restart after dashboard changes respected (deviation is reasoned; list it under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected (see the pid-reuse note)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261220-102601-main-stays-green.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Step 8(a), make the FAKE_GATE_DIR gate also end phase 1 when <dir>/end exists, and exit at once. Or, in Step 9, make "the real ps" and every gated finally write quiet and then end. Today, a test that writes only end waits the full 30 s FAKE_GATE_MAX_MS. (evidence: plan Step 8a and Step 9 "the real ps"; FAKE_SUITE in apps/test-worker/test/worker-helpers.mjs lines 23-42)
2. In Step 6, also use stopTree() in the finally of the test "signal: SIGTERM stops the suite and its grandchild, exit 143, the ticket is given back". Hoist its w out of the try. Today, an early assert failure there leaves the wrapper and the fake, which waits forever. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs lines 1409-1430)
3. Handle the same resume race in apps/dashboard/test/dashboard-launch.test.mjs "resume continues in the mode the run was launched with": pr-run is resumed at line 91 and again at line 96. Add a local retry helper (the file may not import watcher-helpers.mjs, per the rule in apps/dashboard/AGENTS.md), or create a follow-up ticket and name it in Context. (evidence: dashboard-launch.test.mjs lines 91-97; resumeRun() in apps/dashboard/features/launch/routes.mjs line 158)
4. In Step 5, retry only the refusal 'a resume of this plan runs now' (RESUME_BUSY.resume), and fail at once with the answer on any other { ok: false, output }. Or keep the last answer and put it in the error after the timeout. Also name the `what` argument: until() is (fn, what, ms). (evidence: watcher-helpers.mjs lines 110-118; routes.mjs lines 173 and 709-710; server.mjs line 346)
5. In Step 6(b), send SIGKILL only to a pid for which running(pid) is true. Say that r.pids is a folder (read its fake-*.pid files). Say that stopTree catches the timeout of until() and throws an error that names the pids that still run. (evidence: check-slot.selftest.mjs lines 83, 107-113, 121-128)
6. In Hard rules, keep the no-restart reason, and add that the run report lists "no restart needed: only test files under apps/dashboard/features/ changed" under Open items. (evidence: root AGENTS.md, Hard rules, "Restart after dashboard changes")
7. In Step 9 "a running job", remove FAKE_SLEEP when FAKE_GATE_DIR is set. In Step 8(a), give the gate line a fixed text that readProgress() ignores (for example "gate wait"). (evidence: worker.test.mjs line 926; apps/test-worker/job-status.mjs lines 52-71)
8. Correct the Lane header count (Affected files has 13 entries), or name the command that measured 12.

ADD THESE EDGE CASES:
- A gated worker test that fails in gate phase 1: the finally ends the suite at once.
- A resume refused as live or pr-update: the helper fails at once and shows the answer.
- The stopTree success path: no signal to a pid that no longer runs.
- bootstrap-collect-run: the first fixture clone fails; the fixture variable stays unset, and after() does not throw.

Do not change anything the validation did not flag.
```
