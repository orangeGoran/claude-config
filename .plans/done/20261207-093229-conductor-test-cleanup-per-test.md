# Plan: Conductor test cleanup per test

- **Base**: main
- **Parent**: .plans/20261206-114057-parallel-runs-parent.md
- **Tickets**: #69
- **Sprint**: pipeline-speed
- **Waits for**: claude-config plan 20261206-151431-server-tests-on-ticks merged

## Goal

Each test of `apps/dashboard/test/conductor.test.mjs` removes, at its end, the projects it registered and stops the chat relays of those projects. So the registry of the main HOME and the number of live relays stay small for the whole file, and the time per test stops growing along the file. This is item 5 of the parent plan (Parallel runs). The owner marks it urgent: one pipeline run spent 4.5 of its 5 hours waiting for `npm test`.

## Context

- Parent plan sections: Plans item 5 (and item 2: plan `20261206-151431-server-tests-on-ticks` changes the same helpers; item 3: the same cause in `watcher.test.mjs`).
- The cause (issue #69, measured 2026-12-06): one run of the conductor file takes 20 to 30 minutes; the average end-to-end test takes 7.6 s at tests 31 to 45 and 25.6 s at tests 76 to 88.
  1. `world()` registers 2 repos (`<g>-api`, `<g>-web`) in the shared HOME, and 5 other tests register more projects with 6 plain `register()` calls (`grep -n "register(\[" <that file>`). No test removes them. `grep -c "await world('" <file on the branch below>`: 80 calls, so 160 projects at the end.
  2. Each watcher tick reads the PR list of every registered project (`refreshPrList()` and `watchProject()` in `apps/dashboard/server.mjs`); each read starts the fake `gh` (a Node process). With `settle()` of plan 2, each check asks for one tick.
  3. The fake claude chats and their `chat-relay.mjs` processes stop only in the file's `after()`; about 130 run during a run.
- This plan builds on the branch `auto/20261206-151431-server-tests-on-ticks` (commit b10415c, no PR yet; its worktree stopped in a merge with `main`). Its shape of the file, read in this session from `../worktrees/claude-config/20261206-151431-server-tests-on-ticks/apps/dashboard/test/conductor.test.mjs`: `import { test, before, after } from 'node:test'`; module state `tmp, bin, ghDir, claudeDir, home, port, server`, `servers`, `homes`; helpers `envFor()` (with `DASH_TEST_TICK: '1'`), `startServer()`, `stop()`, `until()`, `tick()`, `ticks()`, `settle()`, `quiet()`, `restartMain()`, `newHome()`, `register(entries, h = home)`, `relaySocks(h, p, g = null, who = null)`, `killRelay(sock)`, `world(g, { h, p, plans, github })`, `leadOf(w, …)`; `after()` stops all servers, then kills every relay of every HOME in `homes` through its socket, then removes `tmp`. 120 top-level tests (`grep -c "^test(" <that file>`).
- The server reads the registry file again on each call (`loadRegistry()` → `allProjects()` in `apps/dashboard/server.mjs`), so a test that rewrites `pipeline-projects.json` unregisters a project with no server call.
- The chat meta file (`chatRelayStart()` in `server.mjs`) names its owner in `project`: `group:<group>` for a conductor, `lead:<project>` for a lead chat slot, the plain project name for a plan chat. `chatReattach()` in `server.mjs` documents the first two.
- `chat-relay.mjs`: `{"relay":"kill"}` on the socket sends SIGTERM to claude; when claude exits, the relay closes its socket server and exits. So a killed relay's socket file goes away (with the fake marker `slow-exit`, claude exits 4 s after SIGTERM). `killRelay()` resolves 300 ms after it sends the kill, before the relay ends; so the cleanup waits for the socket files itself.
- A relay's command line holds a hashed socket path and the claude arguments, not the test folder (`chatRelayStart()`), so a `ps` line search cannot find the relays of this file. The socket files are the reliable sign of a live relay.
- Decisions taken for this plan: see `## Decisions taken for the owner`.
- Open decisions this plan does not take: None.

## Decisions taken for the owner

- **One `afterEach()` hook, fed by `register()`, instead of `t.after()` in `world()`.** `register()` records each entry it writes (HOME, name, group) in a list of the running test; a top-level `afterEach()` removes those projects from their registry and stops their relays. — Reason: `world()` gets no test context `t`, and about 80 `world()` calls plus 6 plain `register()` calls would need one; the hook also covers the projects that tests register without `world()` (for example `cd-mp-api`, `cd-lroutes-solo`).
- **The cleanup unregisters first, then stops the relays, then waits (up to 10 s) until their socket files are gone.** Each pass of the wait scans the meta files again and kills again, so a relay that was still starting (a young meta file with no socket yet) or a chat that started after the registry write is ended too. A relay that still runs after 10 s fails the cleanup with an error that names its chat owner (`project` of the meta file). — Reason: after the registry write, the server cannot start a chat of these projects again (a `conductorSoon()` timer finds no group); `killRelay()` does not wait for the relay to end, and the slow fake exit takes 4 s.
- **The relays are found by the meta `project` of the chat (group, lead and plan chats of the recorded projects), on every port folder of the recorded HOME.** — Reason: a test with its own HOME and port (`{ h, p }`) may have stopped its server already; the socket kill does not need the server.
- **Keep `after()` as it is (safety net).** — Reason: the issue asks for it; a test that fails before its end, or a relay that a test started with no project, still ends there.
- **Guard: a last test, not a check before each test.** The last test of the file reads the registry of every HOME in `homes` (the main HOME and the HOMEs of tests with their own server, also when that server is stopped) with no fallback and expects `[]`, and expects no relay socket file of those HOMEs on disk (after a wait of up to 10 s for the slow exits). — Reason: it mirrors the last test of `apps/dashboard/test/watcher.test.mjs` ("the main HOME holds no project at the end: …", merged with plan 3), it names the leaked projects, and it does not depend on the order of the tests. The issue's optional "at most 4 at the start of each test" is replaced by this stricter check.
- **The check of "time per test does not grow" is an aggregate: the file's total wall and CPU time from `scripts/test-cost.mjs`, before and after (it does not show the time of each test); "no relay left" is the relay check of the last test; no per-test timing run and no `ps` count.** — Reason: `test-cost.mjs` prints only file totals, and a second 20-minute run only for per-test durations doubles the cost; a `ps` line cannot tie a relay to this file (Context) and has no allow rule for a headless run; the guard test checks the cause directly.
- **Conductor (owner's by-hand go, 10:2x):** the flaky test of the test-cost runs is named with a scratch script outside the repo that starts the file detached, as `scripts/test-cost.mjs` does (option B); when that run passes, #69 ships as is and #74 names the tests — no repo change for the diagnosis, and headless pipeline runs also start `node --test` with no terminal.
- **`apps/dashboard/AGENTS.md`: the rule "A server test removes the projects it registers" names the `afterEach()` way too.** — Reason: the rule today allows only `unregister()` in a `finally` or a registry write-back, so the rule audit of the run would flag the hook.

## Hard rules

- **Restart after dashboard changes:** not touched. Only `apps/dashboard/test/conductor.test.mjs` changes; the server and the page do not change, so no restart is needed.
- **No npm dependencies:** the hook uses `afterEach` from `node:test` and the existing helpers; no package.
- **Public repo: no private data:** the test data stays made-up (`cd-*` groups, `example.test` URLs); no path of the owner's machine goes into the file.
- **Global rules affect every project:** not touched (no root `CLAUDE.md`, no `skills/` change).
- **Never stop processes by name:** the cleanup stops relays only with `killRelay()` through their sockets (`{"relay":"kill"}`), as `after()` does. No step lists or stops processes.
- **Tests for logic changes:** the change is test code. The new last test guards it (revert checks in Tests).
- **Docs: current state only:** `apps/dashboard/AGENTS.md` gets one more way in its existing rule "A server test removes the projects it registers" (current state, one line). `docs/roadmap.md` and the parent plan get current-state lines only.

## Contracts

None.

## Reference implementation

- Closest existing pattern: plan 3, `.plans/done/20261206-233355-watcher-test-projects-cleanup.md` (merged; the same cause in `apps/dashboard/test/watcher.test.mjs`: remove the projects after their last use, and its last test "the main HOME holds no project at the end: each test removes the projects it registers"), and the `after()` hook of `conductor.test.mjs` (relays stopped through `relaySocks()` and `killRelay()`).
- Files read end to end: the helper part of `conductor.test.mjs` on the branch above (`FAKE_CLAUDE` to the first test), `.plans/20261206-233355-watcher-test-projects-cleanup.md` (Steps, Tests), `scripts/test-cost.mjs` (header and `rowOf()`), `chatRelayStart()` / `chatReattach()` / `loadRegistry()` in `apps/dashboard/server.mjs`, the kill path of `apps/dashboard/chat-relay.mjs`.
- Mirror: `watcher.test.mjs` last test "the main HOME holds no project at the end: …" → `conductor.test.mjs` new last test with the same check for every HOME in `homes`, plus the relay check; `after()` relay loop → the new `afterEach()` relay loop, limited to the test's projects.
- Deviations: `afterEach()` instead of `unregister()` in a `finally` of each test — about 86 call sites in this file, against 1 in `watcher.test.mjs`; one hook is smaller and cannot be forgotten by a new test.

## Affected files

- `apps/dashboard/test/conductor.test.mjs` — modified: `afterEach` import, a list of the projects of the running test, `register()` records into it, new `cleanupTest()` helper and `afterEach()` hook, new last test.
- `apps/dashboard/AGENTS.md` — modified: the rule "A server test removes the projects it registers" names the `afterEach()` way.
- `docs/roadmap.md` — modified: the "Parallel runs" line names this plan as built.
- `.plans/20261206-114057-parallel-runs-parent.md` — modified: item 5 marked built, with the `.plans/done/` path.
- `changelog.d/20261207-conductor-test-cleanup-per-test.yaml` — new: the release note.

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The new hook is a top-level `afterEach()` of `node:test` in the same test file.

## Breaking changes

None. `register(entries, h = home)` keeps its signature and its effect; it only records the entries too. All callers are in `conductor.test.mjs` (`grep -n "register(" apps/dashboard/test/conductor.test.mjs`).

## Steps

1. **Check the base.** `grep -n "const settle = \|const killRelay = \|const relaySocks = \|const world = \|const register = " apps/dashboard/test/conductor.test.mjs`: its output must hold a line for each of the 5 names (the exit code alone proves only one; plan 2 is merged). One name is missing → stop and report BLOCKED (the base is not the shape this plan builds on).
2. **Baseline.** Run `node scripts/test-cost.mjs apps/dashboard/test/conductor.test.mjs` in the background (Bash `run_in_background: true`, timeout 7200000) and wait for its notification; run nothing else meanwhile (`apps/dashboard/AGENTS.md`: run the server test files one at a time). Write its row (wall s, CPU s, cores, pass, fail) and `cores available` into the run report as "before". The baseline counts only when the command exits 0, `why` is empty and `fail` is 0. Else write the row and its `why` as "before (failed)", take `grep -c "^test(" apps/dashboard/test/conductor.test.mjs` as the test count of step 8, and continue (the plan's change does not depend on the baseline; the comparison of times is then "not comparable").
3. `apps/dashboard/test/conductor.test.mjs` → import `afterEach` too: `import { test, before, after, afterEach } from 'node:test';`. Next to `const homes = [];` add `const testProjects = [];   // the projects the running test registered: { h, name, group }, for afterEach()`.
4. Same file → `register(entries, h = home)`: after the `writeFileSync`, add `for (const e of entries) testProjects.push({ h, name: e.name, group: e.group || null });`. Doc comment above it: "Adds the entries to the registry of HOME h. The project leaves the registry at the end of the test (afterEach)."
5. Same file → after `killRelay`, add `cleanupTest()` with a doc comment: "Removes the projects that the running test registered from their registries, then ends the chats of those projects (conductor, lead and plan chats; through their sockets, never by process name) and waits until their sockets are gone." Body: take all entries out of `testProjects` (`splice(0)`); group them by `h`; for each `h`:
   - Registry: read `path.join(h, '.claude', 'pipeline-projects.json')` with `JSON.parse(readFileSync(f, 'utf8'))`, keep the entries whose `name` is not in the test's names, and write it back as `register()` writes it. A registry file that is missing or broken: skip only this write (the last test reads every registry with no fallback and fails on it, so the leak is not hidden).
   - Relays: build the set of chat owners `name`, `'lead:' + name` and, for each group that is not null, `'group:' + group` (`cd-lroutes-solo` has no group). A helper `ownerMetas(h, owners)` scans each entry of `path.join(h, '.claude', 'pipeline-dashboard', 'chats')` (when it exists) that is a folder (`statSync(…).isDirectory()`; a test can put a file there), reads each meta file with the existing `readJson()`, and gives `{ project, sock, young }` for each one whose `project` is in the set and has a `sock`; `young` is true when the meta file's `mtimeMs` is less than 3000 ms old.
   - Kill and wait, in one loop: `await until(async () => { const live = ownerMetas(h, owners).filter((m) => existsSync(m.sock) || (m.young && !killedSocks.has(m.sock))); for (const m of live) { killedSocks.add(m.sock); if (existsSync(m.sock)) await killRelay(m.sock); } if (live.length) throw new Error('still running: ' + live.map((m) => m.project).join(', ')); return true; }, 'the end of the relays of the test', 10000)`. Each pass scans again, so a chat that starts after the registry write (a delivery that was already running) is found too; a meta file with no socket yet that is younger than 3 s counts as a relay that is still starting (the server writes the meta file before the relay listens, `chatRelayStart()`), and a later pass kills it; a socket that the loop already killed and that is gone counts as ended, so a test does not wait the 3 s for a chat it ended. The thrown Error makes `until()` name the owners on a timeout, so the hook fails and names them.
   Add `statSync` to the `node:fs` import when it is not there. Next to `testProjects` add `const killedSocks = new Set();   // every relay socket that cleanupTest() saw, for the last test`.
6. Same file → after `after(…)`, add `afterEach(async () => { await cleanupTest(); });` with the comment "each test removes its projects and ends their chats: a project left in the registry makes every later tick slower (issue #69)".
7. Same file → add a new last test (after the current last test): `test('every HOME holds no project and no live chat relay at the end: each test removes what it registers', async () => { … })`. For each `h` of `homes` (the main HOME and the HOMEs of tests with their own server, also a stopped one): it reads `JSON.parse(readFileSync(path.join(h, '.claude', 'pipeline-projects.json'), 'utf8')).projects` (no fallback: a missing or broken file throws), asserts it is an array, and `assert.deepEqual(projects.map((e) => e.name), [], 'a test left these projects in ' + path.basename(h))`. Then, with `until(…, 'the relays of every HOME end', 10000)`, it waits until no meta file under `path.join(h, '.claude', 'pipeline-dashboard', 'chats', <each port folder>)` of any `h` has a `sock` that `existsSync()` finds, and no path of `killedSocks` exists (this also covers a relay whose meta file a server restart removed before the relay ended, `chatReattach()`); the check throws an Error that lists the `project` (or the socket path) of each live one, so `until()` names them on a timeout. `node:test` runs the top-level tests of a file in file order, so this test runs after the `afterEach()` of every other test.
8. **After.** Run `node scripts/test-cost.mjs apps/dashboard/test/conductor.test.mjs` in the background as in step 2 and wait for its notification. It passes only when: the command exits 0, `why` of the row is empty, `pass` is the test count of step 2 plus 1 and `fail` is 0. Write the row next to "before" with the change of wall and CPU time in percent (or "not comparable" after a failed baseline). Passed → step 10.
9. Only when step 8 did not pass: run `node --test apps/dashboard/test/conductor.test.mjs` in the background to get the names of the failed tests. Sort each failure:
    - A test that reads a project or a chat of an earlier test (it fails only now) → that test needs its own `world()`; give it one, with a new group name.
    - The new last test names a project or a relay that no failed test left → a leak the hook missed (for example a chat whose meta `project` is not of a registered project): fix `cleanupTest()` for that kind, or end it in that test.
    - A follow-on failure of a test that failed for its own reason → fix that test only when the failure comes from this change.
    - The `afterEach()` hook fails with "the end of the relays of …" → a fake chat that does not end on the kill (for example a marker that holds the exit); end it in that test before its end, or raise the wait only for the `slow-exit` case.
    Then go back to step 8. After 2 failed rounds, stop and report the failures as open items.
10. `apps/dashboard/AGENTS.md` → the rule "**A server test removes the projects it registers.**": after "or write back the registry text that the test read first." add "or let a top-level `afterEach()` remove what `register()` recorded and end the chats of those projects through their sockets (`cleanupTest()` in `test/conductor.test.mjs`)." Change nothing else in the line.
    Then `docs/roadmap.md` → the "Parallel runs" line: write the current state of every plan of the parent plan, as its Plans list says at that time (take each state from the parent plan and `.plans/done/`, and the plan count from the number of its Plans items); name plan 5 as built, `.plans/done/20261207-093229-conductor-test-cleanup-per-test.md`. In `.plans/20261206-114057-parallel-runs-parent.md` → Plans item 5, write: "**Conductor test cleanup per test** (built) — `.plans/done/20261207-093229-conductor-test-cleanup-per-test.md` (#69). Each test of `apps/dashboard/test/conductor.test.mjs` removes the projects it registered and ends their chats (`afterEach()`), and its last test checks that every HOME of the file holds no project and no live relay." Change no other item.
11. Release note: run `/changelog-entry` (`changelog.d/20261207-conductor-test-cleanup-per-test.yaml`, `kind: performance`, `audience: internal`, `scope: dashboard`). Then `node .claude/scripts/changelog-validate.mjs --base origin/main` must print `PASS`.

## Tests

### Unit tests

- New last test "every HOME holds no project and no live chat relay at the end: …": the registry of every HOME in `homes` is `[]` and no relay socket of those HOMEs exists after all tests (this covers the own HOMEs of the tests of `cd-nostart`, `cd-retry`, `cd-nowatch`, `cd-ask` and `cd-sp`, and their servers, running or stopped). Revert check 1: make `cleanupTest()` skip the registry write → the test fails and names the `cd-*` projects. Revert check 2: make `cleanupTest()` skip the kill-and-wait loop → the test fails and names live chats (a chat that a later restart of the main server ends is not named, so the test names only some of them). Revert check 3: remove the `testProjects.push` line of `register()` → the test fails and names projects.
- The 120 existing tests keep passing with the per-test cleanup (they prove that no test depends on a project or a chat of an earlier test).

### End-to-end tests

- None new: the file itself is the end-to-end test of the server; this plan changes no endpoint.

### Harness constraints

- The time per test along the file is not asserted in a test (it depends on the machine and its load). It is measured with `scripts/test-cost.mjs` before and after (steps 2 and 8) and written in the run report. Live relays are checked through their socket files (the hook and the last test), not with `ps`: a relay's command line does not name the test folder.

### AI output

None.

## Browser test

None — no screen changes; only a test file changes.

## How to verify

```bash
node scripts/test-cost.mjs apps/dashboard/test/conductor.test.mjs
grep -n "afterEach(" apps/dashboard/test/conductor.test.mjs
node .claude/scripts/changelog-validate.mjs --base origin/main
npm test
```
