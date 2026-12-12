# Plan: Test teardown stops the server's children and waits for the chats before it removes the folder (#209)

- **Base**: main
- **Tickets**: orangeGoran/claude-config#209
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Ticket #209: a dashboard server test sometimes fails in its teardown with `ENOTEMPTY` from `rmSync` (seen in `apps/dashboard/test/dashboard-sessions-page.test.mjs` in the verify re-test of [PR #207](https://github.com/orangeGoran/claude-config/pull/207); the same file alone passes 7 of 7). `ENOTEMPTY` means that a process made a file in a folder that `rmSync` had just emptied. This plan stops the processes that can still write at that time, and makes the folder removal tolerant of the last late writes, in the three test harnesses that share the same teardown.

Root cause (the chain from trigger to symptom; the log of the failed run is not kept, so the exact writer of that run is not proven):

1. `stop()` of `apps/dashboard/test/dashboard-helpers.mjs` sends SIGKILL to the test server and waits for its exit. The server's own child processes do not get a signal: a child of a killed process keeps running. The server starts such children all the time (`gh` through `execFile` in `routes/gh-lists.mjs`, `git` through `gitIn`, the fake claude of a summary). In this harness, the fake `gh` appends a line to `<ghDir>/calls.log` on every call (`FAKE_GH` of `dashboard-helpers.mjs`), and `ghDir` is inside the test folder `tmp`. This is the writer that fits the ticket's file: `dashboard-sessions-page.test.mjs` opens no chat; it only reads pages, which make the server read the PR list through `gh`.
2. For a test that opened a chat, `cleanup()` sends `{"relay":"kill"}` to each chat relay (`apps/dashboard/chat-relay.mjs`; chats outlive the server on purpose), waits a fixed 300 ms and goes on. The relay ends only when its claude exits (`finish()` sends the frame `x\t<json>` and removes the socket). A claude that takes longer than 300 ms can still write its files under the test HOME.
3. `cleanup()` then runs `rmSync(tmp, { recursive: true, force: true })` with no retries, so one late write gives `ENOTEMPTY`, and the test file fails although every test passed.

Fix:

- **At the root, for the server's children:** `stopServer(child)` (new, shared) freezes the server (SIGSTOP, so it starts no new child), kills each direct child of the server that is in the server's own process group (SIGKILL by PID), then kills the server (SIGKILL) and waits for its exit. Children that the server starts detached (their own process group: the chat relays, Shipyard builds, pipeline runs, the scout, the bootstrap upgrade) are not touched: they outlive a server restart on purpose, and the tests of that behavior keep working.
- **At the root, for the chats:** `endRelay(sock, ms)` (new, shared) waits until the relay says that its claude ended (the `x` frame) or the relay is gone (its socket file is removed), with a time limit, instead of a fixed 300 ms. The teardowns end all relays at the same time.
- **For the late writes that no wait can cover** (for example a detached Shipyard build of a test that ended while it ran): `rmSync` with `maxRetries` and `retryDelay`, as `features/watcher/watcher-helpers.mjs` and the bootstrap tests already do (`test/bootstrap-upgrade-run.test.mjs`: "a git process of the run can still write a file while the folder is removed (ENOTEMPTY)").

Example: a test of `dashboard-router.test.mjs` opens a chat, and a page read makes the server start the fake `gh`. At the end, `cleanup()` calls `stop(server)`: the server is frozen, the running fake `gh` (a child in the server's group) is killed by its PID, the server is killed. Then `endRelay(<sock>)` for the chat sends the kill line and resolves `{ pid, ended: true }` when the relay sends `x\t{"code":null,"signal":"SIGTERM",…}` (at most 5 s). Then `rmSync(tmp, RM_RETRY)` removes the folder; a file that a detached child still makes is removed at the next retry instead of failing the file.

## Context

- Parent plan sections: none (a from-pipeline ticket, no parent plan).
- Decisions taken for this plan: D1 to D4 under `## Decisions taken for the owner`.
- Open decisions this plan does not take: none.
- Old data: none (test code only).
- Sibling sweep (the global rule "consistency sweep"): the same `stop()` (SIGKILL of the server only) is in `features/watcher/watcher-helpers.mjs` and `features/conductor/conductor-helpers.mjs`; the same fixed-300 ms relay kill is in the `after()` hook of `watcher-helpers.mjs` and in `killRelay()` of `conductor-helpers.mjs`; `conductor-helpers.mjs` also removes its folder with no retries (`watcher-helpers.mjs` has `maxRetries: 5, retryDelay: 100`). All three get the shared helpers. Two test files remove their own folder after `stop()` with no retries: `features/insights/dashboard-insights.test.mjs` and `features/checklist/dashboard-ledger.test.mjs` (`rmSync(box, { recursive: true, force: true })`); they get `RM_RETRY`.
- Report: the run report keeps the note that the exact writer of the failed run of #209 is not proven (its log is not kept); the unit tests prove each cause, the full suite run proves that nothing else broke.

## Decisions taken for the owner

- **D1 — One shared teardown module, not three copies.** `apps/dashboard/test/teardown.mjs` (new) exports `stopServer(child)`, `sameGroupChildren(psText, serverPid)`, `endRelay(sock, ms, startMs)`, `endRelays(socks, ms)` and `RM_RETRY`; the three harnesses import it. Reason: the three copies drifted already (one has retries, two have none); the repo rule "reuse a sibling" asks for one shared helper.
- **D2 — `stopServer()` kills only the children in the server's own process group, by PID.** Steps: return at once for no child, or a child that has `exitCode` or `signalCode` (today's guard, kept: `cleanup()` of a `setup()` that failed passes no server). Make the exit promise first (`child.once('exit', …)`), so an exit at any later point is not missed. `process.kill(child.pid, 'SIGSTOP')`; an `ESRCH` (the server ended in the meantime) skips to the wait. Confirm the stop: read `ps -o stat= -p <pid>` every 20 ms until its state starts with `T`, at most 1000 ms; a server that is gone or never shows `T` skips the child step (it kills only the server, as today). Then read the process table once (`execFileSync('ps', ['-A', '-o', 'pid=,ppid=,pgid='])`) and give it to the pure `sameGroupChildren(psText, serverPid)`: it takes the server's own `pgid` from its row and gives the PIDs of the rows with `ppid === serverPid` and `pgid === <server pgid>` (a child that the server started detached has its own group, and a child in any other group is kept too). `process.kill(pid, 'SIGKILL')` for each (an `ESRCH` is ignored). Then `child.kill('SIGKILL')` (a stopped process dies from SIGKILL; an error is ignored) and await the exit promise. A failed `ps` call kills only the server, as today. Grandchildren of the server are not killed: their late writes are covered by `RM_RETRY`. It never uses a process name (the AGENTS.md rule "Never stop processes by name"). Reason: these short-lived children are the writers that fit the ticket's file; the detached children must survive a restart (`dashboard-app-build.test.mjs`: "a server restart during a build"; the chat restart tests of the conductor files).
- **D3 — `endRelay()` resolves on the `x` frame, or when no relay listens after its start time, never on a close alone.** It connects to `sock`, keeps a line buffer across data events (as `relayChild()` of `features/chat/routes.mjs` does), writes `{"relay":"kill"}\n` on connect, takes `pid` from the first `p\t<pid>` line, and resolves `{ pid, ended: true }` on an `x\t` line. On a close or an error without an `x` line (for example a newer connection replaced this one: the relay keeps one client at a time), it connects again after 100 ms and sends the kill line again. A connect error `ENOENT` or `ECONNREFUSED` (no relay listens) can mean two things: the relay ended (`finish()` removed the socket), or it is still starting (the dashboard writes the chat file and starts the relay before the relay listens, `chatRelayStart()` of `features/chat/routes.mjs`). So `endRelay()` keeps trying every 100 ms for the first `startMs` (default 1500 ms) of its run; when a relay appears in that time, it gets the kill line as above; when none appears, or after an `x` line was seen on an earlier connection, it resolves `{ pid, ended: true }`. At the time limit (`ms`, default 5000) → `{ pid, ended: false }`. It resolves once, clears its timer and destroys its socket. `endRelays(socks, ms)` runs `endRelay()` for all sockets at the same time (`Promise.all`), so the time of a teardown is the time of the slowest relay, not the sum. Reason: the relay protocol already says when claude ended; a close alone does not prove it.
- **D4 — `RM_RETRY` is `{ recursive: true, force: true, maxRetries: 10, retryDelay: 100 }`.** It is the value of the bootstrap tests (`test/bootstrap-upgrade-run.test.mjs`, `test/bootstrap-collect-run.test.mjs`), chosen there for the same `ENOTEMPTY` of a late git process; Node waits longer at each retry. Reason: the detached children (D2) and a relay that does not end in time (D3) can still write; the retries cover them without a fixed sleep.

## Hard rules

- Restart after dashboard changes: the change touches files under `apps/dashboard/features/` (the test helpers `watcher-helpers.mjs` and `conductor-helpers.mjs`). The server does not load them, but the rule names the folder, so the run report lists `npm run restart` under Open items for the main checkout after the merge.
- No npm dependencies: Node built-ins only (`node:net`, `node:fs`, `node:child_process`) and the system `ps` command.
- Public repo: no private data: no names or paths; the tests use temp folders and made-up socket names.
- Global rules affect every project: not touched (no root `CLAUDE.md`, `skills/` or template change).
- Never stop processes by name: `stopServer()` kills by PID from the process table, filtered by parent PID and process group; `endRelay()` ends a chat through its socket; the new tests stop their own leftover children by PID.
- Tests for logic changes: `apps/dashboard/test/teardown.test.mjs` (new) tests `stopServer()`, `endRelay()` and `endRelays()` with real processes and the real `chat-relay.mjs`.
- Docs: current state only: no doc describes the teardown; no doc change.

## Contracts

None. `endRelay()` reads the existing relay frames `p\t<pid>` and `x\t<json>` and the socket removal of `apps/dashboard/chat-relay.mjs` (its header comment and `finish()`); the relay does not change.

## Reference implementation

- Closest existing pattern: the three `stop()` functions (`dashboard-helpers.mjs`, `watcher-helpers.mjs`, `conductor-helpers.mjs`); `killRelay()` of `conductor-helpers.mjs` and the same inline kill in `cleanup()` of `dashboard-helpers.mjs` and in the `after()` hook of `watcher-helpers.mjs`; the line buffer of `relayChild()` in `features/chat/routes.mjs`; the retry options of `RM` in `test/bootstrap-upgrade-run.test.mjs`.
- Files read end to end: `apps/dashboard/chat-relay.mjs`; read in part: `apps/dashboard/test/dashboard-helpers.mjs` (`FAKE_GH`, `start()`, `stop()`, `setup()`, `cleanup()`, the export line), `apps/dashboard/features/watcher/watcher-helpers.mjs` (`startServer()`, `stop()`, the `before()` and `after()` hooks), `apps/dashboard/features/conductor/conductor-helpers.mjs` (`startServer()`, `stop()`, `relaySocks()`, `killRelay()`, `ownerMetas()`, `cleanupTest()`, the `after()` hook, the export line), `apps/dashboard/features/chat/routes.mjs` (`CHAT_SOCKS`: the sockets are in `/tmp/plans-chat-<uid>`, outside the test folder; the relay spawn with `detached: true`), the `detached: true` spawns of `routes/shipyard.mjs`, `features/launch/routes.mjs`, `features/scout/routes.mjs` and `features/settings/routes.mjs`, `apps/dashboard/test/dashboard-app-build.test.mjs` (the restart-during-a-build test), `apps/dashboard/AGENTS.md`, `package.json` (the test glob takes `apps/*/test/*.test.mjs`).
- Mirror: `stop()` → `stopServer()`; `killRelay()` → `endRelay()`; the relay loops of the teardowns → `endRelays()`; `RM` of `bootstrap-upgrade-run.test.mjs` → `RM_RETRY`; all in `apps/dashboard/test/teardown.mjs`.
- Deviations: `stopServer()` kills the server's same-group children first — reason: the root cause (D2). `endRelay()` waits for the `x` frame instead of a fixed 300 ms — reason: D3. The module lives in `apps/dashboard/test/` and the two feature test helpers import it — reason: it is shared test code of the dashboard; an import of `test/` is not a feature import, so `KNOWN_USES` of `test/features.test.mjs` does not change (its scan looks for imports of `features/` folders).

## Affected files

- `apps/dashboard/test/teardown.mjs` — new: stopServer(), sameGroupChildren(), endRelay(), endRelays() and RM_RETRY, with doc comments.
- `apps/dashboard/features/insights/dashboard-insights.test.mjs` — modified: its own test folder removal uses RM_RETRY.
- `apps/dashboard/features/checklist/dashboard-ledger.test.mjs` — modified: its own test folder removal uses RM_RETRY.
- `apps/dashboard/test/teardown.test.mjs` — new: the cases of the Tests section.
- `apps/dashboard/test/dashboard-helpers.mjs` — modified: stop() is stopServer(); cleanup() uses endRelays() and RM_RETRY.
- `apps/dashboard/features/watcher/watcher-helpers.mjs` — modified: stop() is stopServer(); the after() hook uses endRelays() and RM_RETRY.
- `apps/dashboard/features/conductor/conductor-helpers.mjs` — modified: stop() is stopServer(); killRelay() calls endRelay(); cleanupTest() and the after() hook end the relays with endRelays(); the after() hook uses RM_RETRY.
- `changelog.d/20261212-test-teardown-waits-for-chats.yaml` — new: the release note (a developer note only).

## Wiring & registration

| Thing | Declared in | Exported by | Imported by the consumer | Registration points |
| --- | --- | --- | --- | --- |
| `stopServer()`, `sameGroupChildren()`, `endRelay()`, `endRelays()`, `RM_RETRY` | `apps/dashboard/test/teardown.mjs` | named exports | `apps/dashboard/test/dashboard-helpers.mjs` (`./teardown.mjs`), `apps/dashboard/features/insights/dashboard-insights.test.mjs` and `apps/dashboard/features/checklist/dashboard-ledger.test.mjs` (`../../test/teardown.mjs`, `RM_RETRY` only), `apps/dashboard/features/watcher/watcher-helpers.mjs` and `apps/dashboard/features/conductor/conductor-helpers.mjs` (`../../test/teardown.mjs`) | none; `teardown.test.mjs` is found by the `apps/*/test/*.test.mjs` glob of `npm test` |

## Breaking changes

- `stop(child)` of the three harnesses keeps its name, argument and promise; it now also kills the server's same-group children. Every test file that imports `stop` (`grep -rln "stop" apps/dashboard --include=*.test.mjs` finds the importers of the three export lines) only awaits it. No test depends on a non-detached child of a stopped server: the children that must survive a restart are spawned with `detached: true` (`routes/shipyard.mjs`, `features/launch/routes.mjs`, `features/scout/routes.mjs`, `features/settings/routes.mjs`, `features/chat/routes.mjs`).
- A short-lived child that still runs at `stop()` (the fake `gh`, the notifier, a `git` call) now dies with the server, so a late log line of it is not written any more. No test is known to read such a line after `stop()`; the ~80 `stop()` call sites were not each read, so the full suite run of How to verify is the proof. `stop()` of a test-made helper process with no children kills only that process, as today.
- `killRelay(sock)` of `conductor-helpers.mjs` keeps its name, argument and promise; it now resolves when the relay ended, or after its limit of 3000 ms, instead of after 300 ms. Its callers only await it and read no return value (`grep -rn "killRelay" apps/dashboard --include=*.mjs`): in `conductor-helpers.mjs` (`cleanupTest()`, the lead cleanups, the `after()` hook) and the test files `features/sprints/conductor-sprints-a.test.mjs`, `features/conductor/conductor-conductor-settings.test.mjs` and `features/conductor/conductor-conductor-restarts.test.mjs` (each calls it in a loop over a few relays of one test group).
- `cleanupTest()` keeps its `until(…, 10000)` loop; inside it, the relays of one round end at the same time (`endRelays(socks, 3000)`), so one round takes at most about 3 s, also with several slow relays.

## Steps

1. `apps/dashboard/test/teardown.mjs` (new): `RM_RETRY` (D4, frozen, with a comment that names #209 and the cause); the pure `sameGroupChildren(psText, serverPid)` and `stopServer(child)` (D2); `endRelay(sock, ms = 5000, startMs = 1500)` and `endRelays(socks, ms = 5000)` (D3). Doc comments in ASD-STE100 with the example of the Goal.
2. `apps/dashboard/test/dashboard-helpers.mjs`: import from `./teardown.mjs`; `const stop = stopServer;` in place of the old body (the export line keeps `stop`); in `cleanup()`, collect the sockets of the chat files (`JSON.parse(readFileSync(…)).sock`, a bad file skipped as today) whose socket file exists or whose chat file is less than 3 s old (a relay that is still starting, the rule of `ownerMetas()` in `conductor-helpers.mjs`), so a chat that ended long ago costs no start wait, and `await endRelays(socks)`; the last line `if (tmp) rmSync(tmp, RM_RETRY);`. Keep the comment "chats outlive the server on purpose".
3. `apps/dashboard/features/watcher/watcher-helpers.mjs`: import from `../../test/teardown.mjs`; `const stop = stopServer;`; in the `after()` hook, collect the sockets of all port folders with the same filter as step 2 and `await endRelays(socks)`; `rmSync(tmp, RM_RETRY)`. The file stays under about 800 lines (795 today, `wc -l`; the shorter bodies make room for the import line).
4. `apps/dashboard/features/conductor/conductor-helpers.mjs`: import from `../../test/teardown.mjs`; `const stop = stopServer;`; `const killRelay = async (sock) => { await endRelay(sock, 3000); };` (its comment "never a process name" kept); in `cleanupTest()`, inside the `until()` round, `await endRelays(live.filter((m) => existsSync(m.sock)).map((m) => m.sock), 3000)` in place of the loop of `killRelay()` calls (the `killedSocks` marks stay); in the `after()` hook, `await endRelays(<the sockets of relaySocks() with the filter of step 2>, 3000)` and `if (tmp) rmSync(tmp, RM_RETRY);`.
5. `apps/dashboard/features/insights/dashboard-insights.test.mjs` and `apps/dashboard/features/checklist/dashboard-ledger.test.mjs`: import `RM_RETRY` from `../../test/teardown.mjs`; the `rmSync(box, { recursive: true, force: true })` after `stop()` becomes `rmSync(box, RM_RETRY)`.
6. `apps/dashboard/test/teardown.test.mjs` (new): the cases of **Tests**.
7. `/changelog-entry`: `changelog.d/20261212-test-teardown-waits-for-chats.yaml` (developer note: the dashboard test teardown stops the server's own children, waits for the end of each chat and retries the folder removal; no customer note).

## Tests

### Unit tests

In `apps/dashboard/test/teardown.test.mjs` (no dashboard server). Each case makes a fresh temp folder, waits for readiness before it acts (a socket file that exists, or a `ready` file that the child writes after it set its signal handlers), and in a `finally` kills each process it started by PID (`process.kill(pid, 'SIGKILL')`, `ESRCH` ignored) and removes the folder with `RM_RETRY`. The relay sockets are short paths under `/tmp` (`/tmp/td-<pid>-<n>.sock`, as `CHAT_SOCKS` of the dashboard), under the macOS limit of about 104 bytes:

- **sameGroupChildren() (pure).** A `ps` text with the server row (pid 100, pgid 50), a child in the same group (pid 101, ppid 100, pgid 50), a detached child that leads its group (pid 102, ppid 100, pgid 102), a child in another group that it does not lead (pid 103, ppid 100, pgid 77), and a process of another parent in group 50 (pid 104, ppid 1, pgid 50) → exactly `[101]`. A text with no server row → `[]`.
- **stopServer kills the same-group children and keeps the detached ones (the root cause of the ticket's file).** A small Node "server" starts one child normally (it appends a line to `tick.log` every 50 ms) and one child with `detached: true`, writes both PIDs to a file, then waits. After `await stopServer(server)`: the server has exited; `tick.log` does not grow during the next 300 ms (the main proof); `process.kill(normalPid, 0)` throws `ESRCH` within 1000 ms (polled: a killed child can stay a zombie for a moment); `process.kill(detachedPid, 0)` does not throw (the detached child lives; the `finally` stops it). Without the fix the normal child keeps writing, so the case fails.
- **stopServer guards.** `stopServer(undefined)` and `stopServer(null)` resolve with no error; a child with `exitCode` set resolves at once; a child that exits on its own right when `stopServer()` is called (`node -e "process.exit(0)"`, not awaited first) resolves within 2000 ms with no error and leaves no stopped process.
- **endRelay waits for the end.** The real `chat-relay.mjs` runs a small Node child that writes its PID and `ready`, and on SIGTERM waits 800 ms, writes `late.txt` and exits. `endRelay(sock)` resolves `{ ended: true, pid }` with `pid` equal to the PID the child wrote, and at that moment `late.txt` exists. With the old fixed 300 ms wait this file would not exist yet.
- **A replaced connection is not an end.** While `endRelay(sock)` waits for the slow child of the case above (it acts on the first SIGTERM only, because `endRelay()` sends the kill line again after a reconnect), the test opens a second connection to the same socket (the relay drops the first one). `endRelay()` still resolves only after `late.txt` exists, with `ended: true`.
- **A relay that is still starting.** `endRelay(sock)` is called first; 300 ms later the test starts the relay on that socket with the slow child. `endRelay()` connects when the socket appears, sends the kill line, and resolves `{ ended: true }` after `late.txt` exists.
- **A relay that is gone.** `endRelay(sock, 5000, 300)` of a socket path with no listener and no file resolves `{ ended: true, pid: null }` after about 300 ms (under 1000 ms).
- **The time limit.** The relay runs a child that ignores SIGTERM. `endRelay(sock, 500)` resolves `{ ended: false, pid }` after 400 to 2000 ms; the `finally` kills that child by `pid`.
- **endRelays runs at the same time.** Three relays, each with a child that exits 800 ms after SIGTERM: `endRelays([a, b, c])` resolves after less than 2000 ms, and all three `late.txt` files exist.

### End-to-end tests

- The existing server test files of the three harnesses are the end-to-end check, run one at a time (the rule "Run the server test files one at a time"), each with no teardown error: `apps/dashboard/test/dashboard-sessions-page.test.mjs` (the file of the ticket: `stopServer()` and `RM_RETRY`), `apps/dashboard/test/dashboard-router.test.mjs` (a dashboard file that opens chats: `endRelays()`), `apps/dashboard/test/dashboard-app-build.test.mjs` (a detached build survives a server restart: D2 keeps detached children), `apps/dashboard/test/watcher-chat.test.mjs` (the watcher harness with chats) and `apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs` (the conductor harness: chats survive a restart, `killRelay()`).

### Harness constraints

- A flaky race cannot be proven absent by one run: the unit cases prove each root cause (same-group children stop, the wait covers a slow chat), and the retries cover the late writes of detached children that no test can time. The full suite run is the evidence that nothing else broke.
- `ps -A -o pid=,ppid=,pgid=` works on macOS and Linux; the suite runs on macOS.

### AI output

None.

## Browser test

None — test code only; no screen changes.

## How to verify

```bash
node --test apps/dashboard/test/teardown.test.mjs
node --test apps/dashboard/test/dashboard-sessions-page.test.mjs
node --test apps/dashboard/test/dashboard-router.test.mjs
node --test apps/dashboard/test/dashboard-app-build.test.mjs
node --test apps/dashboard/test/watcher-chat.test.mjs
node --test apps/dashboard/features/conductor/conductor-conductor-restarts.test.mjs
node --test apps/dashboard/test/features.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
node .claude/scripts/check-slot.mjs full
```
