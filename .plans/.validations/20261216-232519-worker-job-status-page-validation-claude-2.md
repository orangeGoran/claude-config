**Validation round:** 2

## Plan validation: 20261216-232519-worker-job-status-page.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Breaking changes / Edge cases] The new 5 s sample age rule breaks the existing ps-hook status tests and shows `cpu -` after each phase change. — Step 5 (plan:103) makes tick() call `sample(sampleMs)`. sample() returns at once when `Date.now() - st.sampledAt < maxAgeMs`. Step 6 (plan:104) sets the default `sampleMs = 5000`. Nothing resets `st.sampledAt` when the phase changes: mark() is at `apps/test-worker/worker.mjs:628-637`, and plan 2 only sets `st.tree = null` there. The test helper `apps/test-worker/test/worker-helpers.mjs:127-128` passes no `sampleMs`, so the tests get 5000. In the tests at `apps/test-worker/test/worker.test.mjs:929-944` (`cpu 250%` plus the summary peak), `:946-966` (`now apps/a/test/x.test.mjs`) and `:1035-1043` (real ps), the 100 ms ticks of the setup phases already set `sampledAt`. The test phase (600–800 ms) then starts less than 5 s later. Its ticks reuse no sample, and `st.tree` is null after mark('test'), so every status line of the test phase shows `cpu - · mem -` and no `now` part, and the peak stays 0. All three tests fail. Plan 2's `job-beat.test.mjs` (`cpu === 250` in the test phase) fails for the same reason. In real use, the status line, the beat status and the page show `cpu -` for up to 5 s after each phase change, and the peak misses those samples. The plan's Breaking changes section (plan:91-95) does not list these consumers. — Fix: in Step 5, make mark() also set `st.sampledAt = 0`, so that a new phase and a new child always get a fresh sample. Set `st.sampledAt` only after a ps call for a child, not when there is no child. Add a test: a page sample in phase `install`, then mark('test') less than `sampleMs` later, then the first test-phase tick calls ps. Under Breaking changes, list the existing ps-hook tests (`worker.test.mjs` "a ps hook gives …", "a home behind a symlink …", "the real ps …") and plan 2's `job-beat.test.mjs`, and say that they keep passing with the default `sampleMs` because of the reset.

### Non-blocking concerns
- [Tests that cannot fail] The command test checks for "no text of the home path" (plan:128). But in that test, no line that the worker prints holds the home path. Only the setup-log failure lines hold it (`worker.mjs:793`, `:800` `see ${logFile}`). So the check passes even when hideHome() is missing. — Make hideHome() (or the `state` builder) a named, exported function and unit-test it with a line that holds `o.home` and its real path (a symlinked tmp home). Or let the command test make an install fail, so that a `see <home>/logs/…` line exists.
- [Side effect] pageState() calls `j.status?.()` (plan:104). Per plan 2 Step 2, status() calls drain() and adds 1 to `st.seq` on each call. So each 2 s page read raises the seq that the beats send. This is harmless for the book (it keeps a higher seq), but it is not said. — Say so in Step 6, or give status() a no-bump flag for the page.
- [Step placement] Step 6b (plan:105) is a `job-status.mjs` step, but it ends with "Add pageState to the return object and to the doc comment of makeWorker()", which is a `worker.mjs` edit. Step 6 also uses statusTextOf() before 6b adds it. — Move that sentence to Step 6, and put 6b before 6.
- [Wiring] statusTextOf() is a new export of `apps/test-worker/job-status.mjs` that `worker.mjs` imports. The Wiring table (plan:84-87) does not list it. requestOk() and pageHtml() are exported for the tests only. — Add a row (or a line) for statusTextOf().
- [Reference deviation] requestOk() leaves out the linkOpen() exception of crossSiteReason() (`apps/dashboard/server.mjs:213-214`, `:221`). A link from the dashboard at `127.0.0.1:4899` to the page would send `Sec-Fetch-Site: same-site` and get 403. This is fine today (no link exists), but plan 4 may add one. — Name this under Deviations.
- [Test robustness] The rule "two pageState() reads within 300 ms start one ps call" (plan:126) runs while the ticks (every 100 ms) also call sample(). The ps count is then a count for the whole window, not only for the page reads. — Count the ps calls between two time marks, or set `statusMs` above the test window for that case.
- [Lane] The header says "R1 size: 9 files", and Affected files lists 10 (the changelog included). Not verified: I did not run `node .claude/scripts/lane-check.mjs plan <plan>` (outside the read-only limits).
- [Roadmap] `docs/roadmap.md:47` still says "Two plans … plan 2 (the status in Shipyard) is not written yet". This is not in this plan's scope. The parent plan is current. The conductor can update the line at a later time.

### Edge cases the plan should address
- A phase change while a page-started sample for the old phase is still in flight: sample() for the new phase returns the old promise, and stores nothing. Confirm that the next tick or read starts a fresh sample (with the `sampledAt` reset above).
- `--page-bind ::1` on a computer with no IPv6 loopback: listen fails with EADDRNOTAVAIL. The plan's "page not started (<code>)" line covers it. Add it to the docs sentence, or to one test with a fake listen error.
- A second worker on the same computer with another `--home` and the default port: it gets "page not started (EADDRINUSE)". The docs paragraph should say "use `--page-port`" (Decisions say so; Step 12 does not name it).

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`worker.mjs` 1106 lines; parseOptions `--bench` at :147; main() lock at :1068, finally at :1097; bindOk()/tailscaleAddress() at `features/test-workers/routes.mjs:81-98`; crossSiteReason() at `server.mjs:216`; startWorkerPort() at `worker-port.mjs:94`; 4 WORKER spawns in worker.test.mjs (:545, :572, :602, :1054) and 1 in warm-folders.test.mjs (:628); the `--bench off` bullet in `apps/dashboard/AGENTS.md`; "The worker command." and "The worker log." in `docs/plans-dashboard.md:240`, `:246`; `git grep 4896` outside `.plans/` finds nothing)
- [x] Reference implementation mirrored, deviations justified (except the linkOpen() note)
- [ ] Breaking changes for changed symbols listed (consumer search done): the existing ps-hook tests are missing (blocking item)
- [x] Wiring & registration matches the code (statusTextOf() row missing, non-blocking)
- [x] Scope stays inside the goal; no open decision is taken silently (the bind rule is stricter than the parent's allowedAddress(), and the plan gives the reason)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (200, 403, 404, 405, 421, 500; no login and no tenant)
- [x] Restart after dashboard changes respected (no dashboard code; worker restart under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (example addresses, the home redacted)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the home redaction test cannot fail (non-blocking)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` in `.claude/settings.json`; no deny rule matches; no direct `node --test`)

```
Update the plan at .plans/20261216-232519-worker-job-status-page.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 5, make mark() set st.sampledAt = 0 (next to plan 2's st.tree = null), and set st.sampledAt only after a ps call for a child. Without this, the default sampleMs 5000 makes the test-phase ticks reuse no sample after the setup ticks, so the status lines show "cpu - · mem -" and no "now" part, and the peak stays 0. Add a test: a sample in one phase, then mark() to the next phase less than sampleMs later, then the first tick of the new phase calls ps. Under Breaking changes, list the existing ps-hook tests that depend on this (worker.test.mjs "a ps hook gives …", "a home behind a symlink …", "the real ps …") and plan 2's job-beat.test.mjs. (evidence: apps/test-worker/worker.mjs:628-637, apps/test-worker/test/worker-helpers.mjs:127-128, apps/test-worker/test/worker.test.mjs:929-944, :946-966, :1035-1043)

SHOULD FIX:
1. Make the home-path test able to fail: export the redaction (hideHome or the state builder) and unit-test it with a line that holds the home path and its real path (a symlinked home), or make the command test produce a "see <home>/logs/..." line. (evidence: apps/test-worker/worker.mjs:793, :800; plan Tests "The command")
2. In Step 6, say that each page read calls status(), which drains and raises st.seq (harmless for the book), or give status() a no-bump option. (evidence: plan 2 Step 2)
3. Move "Add pageState to the return object and to the doc comment of makeWorker()" from Step 6b to Step 6, and put Step 6b before Step 6. (evidence: plan Steps 6, 6b)
4. Add statusTextOf() (job-status.mjs → worker.mjs) to Wiring & registration. (evidence: plan Wiring table)
5. Under Reference implementation Deviations, name that requestOk() has no linkOpen() exception, so a same-site link (for example from the dashboard at 127.0.0.1:4899) gets 403. (evidence: apps/dashboard/server.mjs:213-221)
6. Make the sample-rule test count ps calls between two time marks (or with statusMs above the test window), so the 100 ms ticks do not change the count. (evidence: plan Tests, "The sample rule")

ADD THESE EDGE CASES:
- A phase change while a page-started sample of the old phase is still in flight: the next tick or read starts a fresh sample.
- --page-bind ::1 on a computer with no IPv6 loopback: "page not started (EADDRNOTAVAIL)", and the worker goes on.
- A second worker on the same computer with the default port: the docs paragraph says to pass --page-port.

Do not change anything the validation did not flag.
```
