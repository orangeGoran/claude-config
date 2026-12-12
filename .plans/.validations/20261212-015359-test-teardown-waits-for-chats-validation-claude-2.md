**Validation round:** 2

## Plan validation: 20261212-015359-test-teardown-waits-for-chats.md

**Verdict:** APPROVE WITH CHANGES

The round-1 rewrite holds up. The `ps` filter on ppid and pgid does what it should. A non-detached child of the server has the server's pgid, and the server's pgid is the test runner's group because the harness spawns the server without `detached`. Such a child's pgid is not its own pid, so the plan kills it. A `detached: true` child leads its own group (pgid == pid), so the plan skips it. Every child that must outlive a server restart is spawned detached: `routes/shipyard.mjs:152`, `features/launch/routes.mjs:67` and `:148`, `features/scout/routes.mjs:107`, `features/settings/routes.mjs:264` and `features/chat/routes.mjs:108`. The only non-detached long-lived child is the chat-session probe `claude` at `features/chat/chat-session.mjs:142-143`. It has stdin piped to the server, so today it already ends when the server dies (fake claude: `process.stdin.on('end', () => process.exit(0))`). The QA report server runs inside the server process (`server.mjs:59`), not as a child. SIGSTOP and then SIGKILL is sound: a stopped process still dies from SIGKILL. I found no test that depends on a non-detached child of a stopped server; see the non-blocking note about the notifier and the fake gh logs. I found no blocking issues.

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / robustness] D2 says "return at once for a child that has `exitCode` or `signalCode` (as today)" but leaves out the `!child` guard. Today's `stop()` has that guard (`apps/dashboard/test/dashboard-helpers.mjs:255`, `watcher-helpers.mjs:148`, `conductor-helpers.mjs:221`). When `setup()` throws before `start()` returns, `cleanup(server)` passes `undefined`, and `child.pid` would throw a TypeError that hides the real error. — Fix: in D2 and Step 1, write "return at once when `!child`, or the child has `exitCode` or `signalCode`".
- [Edge case / robustness] D2 does not say what happens when `process.kill(child.pid, 'SIGSTOP')` throws (`ESRCH`: the server ended between the check and the signal). — Fix: catch `ESRCH` on SIGSTOP the same way as for the child kills, then go on to the exit wait, or return when `exitCode` is now set.
- [Test flakiness] Unit case "stopServer kills the same-group children": the check is a single call, `process.kill(normalPid, 0)` throws `ESRCH`. The killed child is a zombie of the stopped server. When the server dies, launchd adopts and reaps it, and that happens apart from the test's `exit` event. On Linux, `kill(zombie, 0)` succeeds, and on macOS the reap window is short but real. A one-shot check can fail now and then, which is the kind of flake this plan exists to remove. — Fix: poll for `ESRCH` with a short deadline (for example 1 s), and keep the stronger check ("`tick.log` does not grow during the next 300 ms") as the main proof.
- [Discrepancy] The Goal (item 1) says the fake gh of `dashboard-helpers.mjs` appends to `<ghDir>/<repo>/calls.log`. The code writes `path.join(dir, 'calls.log')` with `dir = FAKE_GH_DIR = ghDir` (`apps/dashboard/test/dashboard-helpers.mjs:56-57`, `:219`), so the file is `<ghDir>/calls.log`. The per-repo `calls.log` belongs to the watcher harness (`features/watcher/watcher-helpers.mjs:405`). — Fix the path in the Goal.
- [Sibling sweep] Two more server harnesses use the shared `stop()` and remove their own folder with no retries. `features/insights/dashboard-insights.test.mjs:157-158` and `features/checklist/dashboard-ledger.test.mjs:76-77` both run `rmSync(box, { recursive: true, force: true })`. They get `stopServer()` through the import, but not `RM_RETRY`. — Either switch them to `RM_RETRY` (one import each), or name them in the Context sibling sweep as left out, with the reason.
- [Behaviour change, not verified] Today a short-lived non-detached child (the fake gh, the watcher notifier `bin/notifier` through `DASH_NOTIFIER`, a git call) can finish and write its log line after the server is killed. After the change, that child dies with the server. A test that stops a server and then reads `calls.log`, `notify.log` or `claude-calls.log` for a line from a call that was still running would now miss that line. I did not search every `stop()` call site for this pattern (there are about 80). — Proof: the full suite run in How to verify (`check-slot.mjs full`). Add one sentence to Breaking changes that names this change.
- [Breaking-changes wording] `grep -rln "stop" apps/dashboard --include=*.test.mjs` matches far more than the importers. Several call sites pass a test-spawned helper, not a server (`await stop(helper)` in `features/watcher/watcher-watcher.test.mjs:460`, `watcher-pr-update-a.test.mjs`, `watcher-hold.test.mjs:115`). `stopServer()` handles those fine (SIGSTOP, no children, SIGKILL). — Say in Breaking changes that `stop()` is also called on helpers with no children, and that this is safe.
- [Harness] The unit tests make Unix sockets under `os.tmpdir()`. On macOS that path is `/private/var/folders/…/T/<mkdtemp>/`, so it is long, and a Unix socket path must stay under 104 bytes. — Use short socket names (for example `a.sock`), or put them in a short folder under `/tmp`, as `CHAT_SOCKS` does (`features/chat/routes.mjs:59`).
- [Test fixture] In "a replaced connection", `endRelay()` reconnects and sends the kill line a second time. The slow child gets a second SIGTERM. — Make that child's SIGTERM handler run once (`process.once('SIGTERM', …)`), so a second timer cannot change when `late.txt` appears.

### Edge cases the plan should address

- `stopServer(undefined)` or `stopServer(null)`: keep today's no-op, so a failed `setup()` shows its real error.
- The server ends between the `exitCode` check and the SIGSTOP (`ESRCH`).
- A zombie child just after the server's exit: the unit check must allow for the reap delay.
- Grandchildren of the server (for example a git hook under `gitIn`, or the `env` → node of a shebang, which keeps the same PID) are not killed. `RM_RETRY` covers them; say so in Harness constraints.
- The relay replays `x` to a new connection when `ended` is already set (`apps/dashboard/chat-relay.mjs:82`). Confirm that the D3 reconnect path takes that `x` as ended (it should, because D3 resolves on any `x\t` line).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Exception: the `calls.log` path (non-blocking). `teardown.mjs` and `teardown.test.mjs` are new, as planned.
- [x] Reference implementation mirrored, deviations justified. Checked: the three `stop()` bodies, `killRelay()` at `conductor-helpers.mjs:326-330`, the line buffer in `relayChild()` at `features/chat/routes.mjs:61-76`, and `RM` at `test/bootstrap-upgrade-run.test.mjs:195` and `test/bootstrap-collect-run.test.mjs:148` (both `maxRetries: 10, retryDelay: 100`).
- [x] Breaking changes for changed symbols listed (consumer search done). Two extra notes above: helpers passed to `stop()`, and child-process log lines that can be lost.
- [x] Wiring & registration matches the code. The `package.json` test glob takes `apps/*/test/*.test.mjs`. The import of `test/` from the feature helpers is not a feature import: the scan in `test/features.test.mjs:213-237` only checks imports of `features/<name>/`.
- [x] Scope stays inside the goal; no open decision is taken silently. `docs/roadmap.md:56` says "None at the repo level".
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint).
- [x] Restart after dashboard changes respected (listed under Open items).
- [x] No npm dependencies respected (Node built-ins and the system `ps`).
- [x] Public repo: no private data respected.
- [x] Global rules affect every project respected (not touched).
- [x] Never stop processes by name respected (PIDs from `ps`, sockets for relays).
- [x] Tests for logic changes respected (`apps/dashboard/test/teardown.test.mjs`).
- [x] Docs: current state only respected (no doc change needed).
- [x] Contracts respected (the relay frames are read, not changed).
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. `Bash(node --test*)`, `Bash(node .claude/scripts/changelog-validate.mjs*)` and `Bash(node .claude/scripts/check-slot.mjs *)` are at `.claude/settings.json:41`, `:49` and `:38`. No deny rule matches. All the listed test files exist, apart from the new `teardown.test.mjs`.

```
Update the plan at .plans/20261212-015359-test-teardown-waits-for-chats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In D2 and Step 1, keep today's `!child` guard: stopServer() returns at once when the child is missing or has exitCode or signalCode (evidence: apps/dashboard/test/dashboard-helpers.mjs:255).
2. In D2, catch ESRCH from process.kill(child.pid, 'SIGSTOP') (the server ended between the check and the signal) and go on to the exit wait.
3. In the unit case "stopServer kills the same-group children", poll for ESRCH from process.kill(normalPid, 0) with a short deadline (about 1 s) instead of one check: the killed child is a zombie until launchd reaps it after the server exits. Keep "tick.log does not grow" as the main proof.
4. Fix the Goal: the fake gh of dashboard-helpers.mjs writes <ghDir>/calls.log, not <ghDir>/<repo>/calls.log (evidence: apps/dashboard/test/dashboard-helpers.mjs:56-57, :219).
5. In the Context sibling sweep, either switch features/insights/dashboard-insights.test.mjs:158 and features/checklist/dashboard-ledger.test.mjs:77 (rmSync(box) with no retries, after stop()) to RM_RETRY, or name them as left out, with the reason.
6. In Breaking changes, add: a short-lived non-detached child (fake gh, the watcher notifier, git) that was still running at stop() now dies with the server, so its late log line is not written; the full suite run is the check. Also say that stop() is called on test-spawned helpers with no children (watcher-watcher.test.mjs:460, watcher-hold.test.mjs:115), and that this is safe.

ADD THESE EDGE CASES:
- Unit tests: keep each socket path under 104 bytes (short names, or a short folder under /tmp as CHAT_SOCKS does).
- The slow child of "a replaced connection" handles SIGTERM once (process.once), because endRelay() sends the kill line again on its reconnect.
- Harness constraints: grandchildren of the server (for example a git hook) are not killed by stopServer(); RM_RETRY covers their late writes.

Do not change anything the validation did not flag.
```
