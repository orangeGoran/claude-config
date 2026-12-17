**Validation round:** 1

## Plan validation: 20261216-232519-worker-job-status-page.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- [Commands / headless allow] The Browser test needs a local worker process (`a local worker with --page-port 4895 --home <tmp>`, plan line 138), so the run starts `node apps/test-worker/worker.mjs ...`. No allow rule matches that command. `.claude/settings.json` lines 33-53 allow only `node .claude/scripts/...`, `node --test*`, `node apps/dashboard/state-load.mjs *`, `node apps/dashboard/dash.mjs *` and `node scripts/test-cost.mjs*`. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:82`) covers `DASH_PORT=* node apps/dashboard/server.mjs*` but not the worker. A headless run stops as BLOCKED when it reaches this step. Fix: write the exact worker command in the Browser test. Then add one more step, marked "(owner, by hand)", that adds `Bash(node apps/test-worker/worker.mjs *)` to `.claude/settings.json` `permissions.allow` (or to `RUN_EXTRA_ALLOW`), or that adds a `stack.extraCommands` row with `"run": true` plus a Commands row in AGENTS.md. Another way: say that the owner runs the Browser test by hand. Plan 2 (`.plans/20261216-232518-worker-job-status-shipyard.md:140`) has the same gap, so the fix can apply to both plans.

### Non-blocking concerns
- [Discrepancy] Step 5 says "Keep `st.sampledAt`". That field does not exist today: the `st` object at `apps/test-worker/worker.mjs:622-625` has no `sampledAt`, and plan 2 Step 2 adds only `tree`. The word should be "Add `sampledAt: 0` to `st`". Also state when sample() sets it: at the start or at the end of the ps read.
- [Vague step / race] Step 5 lets sample() set and clear `st.ticking`. But tick() checks and sets `st.ticking` itself today (`worker.mjs:686-687`). If tick() keeps its own set and then calls sample(), sample()'s guard returns at once and no tick ever samples. If tick() leaves the flag to sample(), the plan does not say what tick() prints when a page sample is already running: skip the 30 s line, or print with the last tree. Spell out the exact control flow: tick() calls drain(), awaits sample() (or skips it when one runs), then prints with `st.tree`.
- [Edge / crash] Step 6 calls `j.sample(sampleMs)` with no await. If that promise rejects (for example a ps hook throws outside a try), the worker gets an unhandled rejection, and in Node 15+ that stops the process. Write `j.sample(sampleMs)?.catch(() => {})`, or require that sample() never rejects (try/finally plus catch, as tick() has at `worker.mjs:707`).
- [Correctness] Step 3 and the page.test.mjs cases start the server with `port 0`. hostOk() must compare against the real listening port (`server.address().port`, the same value as `port()`), not against the `port` argument. With `port` 0, every test request gets 421. Say this in Step 3.
- [Duplicate line] Step 3 says that on a listen error "log gets one line" (as startWorkerPort() does, `apps/dashboard/features/test-workers/worker-port.mjs:142`). Step 7 then also prints `test worker <name>: page not started (<code>)` through the same `out`. The terminal and worker.log get two lines for one event. Pick one: main() prints the line and passes `log: () => {}`, or the page logs the exact text and main() prints nothing. The command test at plan line 117 should assert exactly one such line.
- [Ordering / side effects] Step 7 checks `pageBindOk(o.pageBind)` only after makeWorker(). By then main() has taken the lock, read the token, and run `cleanHome()` (it removes `<home>/jobs`) and `warmFolders()` (it can delete warm folders) (`worker.mjs:1068-1091`). An option error should stop the start before any of that. urlOk() is the model: it is checked before takeLock() (`worker.mjs:1058`). Move the bind check there, and keep "exit 2, no lock" in the test as `worker.test.mjs:488` does.
- [Claim vs code] Decision 6 says "The page shows ... no file path outside the job folder". The ring holds every `out` line, and `worker.mjs:793` and `:800` print `see ${logFile}`, which is `<home>/logs/<key>-<n>-setup.log` (by default under the user's home folder). With `--page-bind <Tailscale address>`, other tailnet devices see that path. Either correct the claim, or show `<home>` as `~` in the page lines.
- [Reference / parent] The parent says the bind is checked "with `allowedAddress()` of `worker.mjs`" (parent lines 18 and 30). The plan instead copies bindOk() of the dashboard feature. The stricter rule (the address must belong to a local interface, and 127.0.0.2 is refused) agrees with the parent. But the Deviations line should name `allowedAddress()` and say why the plan does not reuse it: allowedAddress() accepts all of 127/8 and `::ffff:`, and it does not check the interfaces.
- [Copied rule] The page's inline script must format memory as bytesText() does (`apps/test-worker/job-status.mjs:190-193`), because the page cannot import that module. Plan 2 has a test that checks its copied wvBytes() against bytesText(). This plan has no such check. Add one: cut the copied function out of pageHtml() and compare it for rssKb 204800, 1048575 and 1887436, or send the `mem` text in the JSON.
- [Docs / rules] `apps/dashboard/AGENTS.md` ("A test with a worker port turns off the speed measure") says that a test that spawns worker.mjs passes `--bench off`. After this plan, such a test must also pass `--page off`, or it takes port 4896 of the machine. Mention this in that rule, or in the worker test helpers, so the next spawning test does not miss it.
- [UX edge] hostOk() refuses a Tailscale MagicDNS name (for example `http://mini:4896/`) with 421. The docs paragraph should say "open it with the IP address".

### Edge cases the plan should address
- A page read while a 30 s tick runs ps (and the opposite). Only one ps should run, and no status line should be lost without a word.
- A sample() promise that rejects while no one awaits it (it must not crash the worker).
- A bad `--page-bind`: the worker must exit before the lock and before the start cleanup.
- An HTTP request with no Host header, or with `Host: [::1]:<port>` against a 127.0.0.1 bind (the plan allows the second, by the loopback rule). Test the missing-Host case: it must give 421.
- Port 0 in tests: the Host check must use the real port.
- Two workers on one computer with the default port: the second prints exactly one "page not started (EADDRINUSE)" line and keeps polling.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (`st.sampledAt` does not exist; everything else checked: the 4 spawns at worker.test.mjs:545/572/602/1054, the one spawn at warm-folders.test.mjs:628, "The worker command." and "The worker log." at docs/plans-dashboard.md:240/246, bindOk() at routes.mjs:93, startWorkerPort() at worker-port.mjs:94, 1106 lines in worker.mjs, no 4896 outside .plans/)
- [x] Reference implementation mirrored, deviations justified (one deviation, against the parent's allowedAddress(), is not named)
- [x] Breaking changes for changed symbols listed (consumer search done: makeWorker in worker-helpers.mjs; parseOptions in start.mjs:18/47, whose new defaults keep `npm run worker` working; POLL_TIMEOUT_MS in book.test.mjs is unchanged)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no auth by design; 404, 405, 421 covered)
- [x] Restart after dashboard changes respected (no dashboard file changes; the worker restart is listed)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (see the concern about the home path in the page lines)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the "How to verify" commands are covered by `Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)`, and package.json picks up `apps/*/test/*.test.mjs`; the Browser test's worker command has no allow rule)

```
Update the plan at .plans/20261216-232519-worker-job-status-page.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Write the exact local worker command of the Browser test (node apps/test-worker/worker.mjs --url http://127.0.0.1:<port> --token-file <tmp> --repo <file origin> --home <tmp> --page-port 4895 --bench off), and give it an allow rule for a headless run: add a step marked "(owner, by hand)" that adds Bash(node apps/test-worker/worker.mjs *) to .claude/settings.json permissions.allow (or to RUN_EXTRA_ALLOW), or say that the owner runs the Browser test by hand. (evidence: plan line 138; .claude/settings.json:33-53; .claude/scripts/auto-pipeline.sh:82)

SHOULD FIX:
1. Step 5: replace "Keep st.sampledAt" with "add sampledAt: 0 to st", and say whether sample() sets it at the start or at the end of the ps read. (evidence: apps/test-worker/worker.mjs:622-625)
2. Step 5: spell out how tick() and sample() share st.ticking. tick() must not set the flag before it calls sample(). Say what tick() prints when a page sample already runs. (evidence: apps/test-worker/worker.mjs:685-710)
3. Step 6: call j.sample(sampleMs)?.catch(() => {}), or state that sample() never rejects. (evidence: apps/test-worker/worker.mjs:707)
4. Step 3: hostOk() uses the real listening port (server.address().port), so a server started with port 0 accepts Host 127.0.0.1:<real port>. (evidence: plan line 94, page.test.mjs case at line 111)
5. Steps 3 and 7: print exactly one line on a listen error. Either main() prints "page not started (<code>)" and passes a silent log, or the page logs it and main() does not. Assert one line in the test. (evidence: apps/dashboard/features/test-workers/worker-port.mjs:142; plan lines 94 and 98)
6. Step 7: check pageBindOk(o.pageBind) before takeLock(), next to urlOk(), so a bad option exits 2 with no lock and no cleanHome()/warmFolders(). Update the test at plan line 116 to "no lock was taken". (evidence: apps/test-worker/worker.mjs:1058-1088)
7. Decision 6: correct the claim "no file path outside the job folder". The ring holds the "see <home>/logs/...-setup.log" lines. Either show <home> as ~ in the page lines, or remove the claim. (evidence: apps/test-worker/worker.mjs:793, 800)
8. Reference implementation, Deviations: name allowedAddress() of worker.mjs (the parent names it) and say why pageBindOk() copies bindOk() instead: interface check, no 127/8 range, no ::ffff:. (evidence: parent plan lines 18 and 30; apps/test-worker/worker.mjs:78-88)
9. Tests: add a check that the memory text of the inline page script equals bytesText() for rssKb 204800, 1048575 and 1887436 (cut the copied function out of pageHtml()), or send the formatted mem text in /status.json. (evidence: apps/test-worker/job-status.mjs:190-193)
10. Docs: in apps/dashboard/AGENTS.md ("A test with a worker port turns off the speed measure"), or in the worker test helpers, say that a test that spawns worker.mjs also passes --page off. In the new "The worker page." paragraph, say to open the page by its IP address (a MagicDNS name gets 421).

ADD THESE EDGE CASES:
- A page read during a 30 s tick (and the opposite): only one ps runs, and no status line is lost silently.
- A sample() promise that rejects with no one awaiting it must not crash the worker.
- A request with no Host header gets 421.
- Two workers on one computer with the default port: the second prints exactly one "page not started (EADDRINUSE)" line and keeps polling.

Do not change anything the validation did not flag.
```
