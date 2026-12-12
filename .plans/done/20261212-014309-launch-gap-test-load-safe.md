# Plan: The launch gap tests do not depend on the machine load

- **Base**: main
- **Tickets**: orangeGoran/claude-config#210
- **Lane**: full (off: pipeline.fastLane is not set)

## Goal

Make the two launch gap tests in `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs` pass on a busy machine (load average about 20). Today they wait for a short-lived state ("next start in N s") and measure the gap with the test's own clock. Under load the test sees the state too late, and the run fails with a time-out (ticket #210: 1 fail of 1788 at load about 20, 67 s).

Root cause: the test `launch queue: the gap between two starts, and a resume closes the gap too` calls `inLineWith('q-gap', 'g2', (l) => /^next start in \d+ s$/.test(l.reason || ''), p2)`. `inLineWith()` in `watcher-helpers.mjs` (`settle()` with one tick per try) returns only when g2 is `queued` with that reason. The reason exists only during the 3 s gap: `gateCheck()` in `core/launch-gate.mjs` gives `next start in <n> s` while `now - lastStartAt < gapMs`, and the gap timer of `queueTick()` in `features/launch/routes.mjs` starts g2 by itself when the gap ends. Under load one asked tick takes seconds, the gap ends before the test reads the line, g2 starts, and `inLineWith()` waits for a state that does not come back until `WAIT_MS` (60 s) ends. The same pattern repeats for plan `n` after the resume. The time checks `Date.now() - t1 >= 2000` use the time when the test saw the first start, not the time of the start, so a late first look makes the measured gap too short.

Fix: the test measures the gap with the server's own start times, and it accepts a missed "next start in" state. Each start writes `launch-last.json` (`noteStart()` in `features/launch/routes.mjs`) before it spawns the launcher. The fake launcher of these tests copies that value into a start log, so the test reads the server time of each start. The check of the reason stays, but it is tolerant: every queued state of g2 that the test sees must have the gap reason; when it sees none (g2 already started), the server times still prove the gap.

Example, end to end (load 20, one tick takes 4 s):

1. The test launches g1 and g2 with a 3 s gap. The server starts g1 at server time 1000000 and writes `{"at":1000000}` to `launch-last.json`. The fake launcher appends `1000000 --to-pr g1.md` to `starts.log`.
2. The test's tick takes 4 s. The gap ends at 1003000. The gap timer starts g2 at 1003012 and the launcher appends `1003012 --to-pr g2.md`.
3. Today: `inLineWith()` never sees `next start in 1 s` and fails after 60 s. After this plan: the wait ends when `starts.log` has two lines; the test saw no queued state, so there is no reason to check; it asserts `1003012 - 1000000 >= 3000`. Pass.
4. On a calm machine the test sees g2 queued with `next start in 3 s`; the reason matches the gap form, and the same server time check passes.
5. A bug that drops the gap (g2 starts at 1000040) fails the test: `40 >= 3000` is false.

## Context

- Parent plan sections: none (a from-pipeline ticket, test-only fix).
- Decisions taken for this plan: see Decisions taken for the owner.
- Open decisions this plan does not take: None.
- Old data: not touched (test code only).
- Open pipeline tickets read: 14 (`gh issue list --label from-pipeline --state open --limit 100`); none has `needs-triage`. #203 (`GET /api/launch-gate` slow under load) is also a load symptom, but a different cause (an HTTP answer time, not the gap state), so it stays its own ticket.
- `docs/roadmap.md`: not touched; a flaky test fix serves no roadmap item.

## Decisions taken for the owner

- **Server start times and a tolerant reason check, not a longer gap.** The test reads the server time of each start from a start log that the fake launcher writes, and accepts a missed "next start in" state. Reason: a longer gap (for example 15 s) adds about 25 s to every run and still fails when one tick is slower than the gap; the server times do not depend on the tick speed at all.
- **The sibling test `a check that only the gap holds checks again when the gap ends` gets the same fix.** It measures `Date.now() - t1 >= 1000` with the test clock and waits only 10 s for the second start. It now uses a 10 s gap (was 1.5 s), proves that the a2 launch came while the gap still held, asserts the server start times (>= 10000 ms apart) and waits 30 s. Reason: the same race class (consistency sweep). The gap timer is armed only by a check that finds the gate closed by the gap (`startFromLine()` in `features/launch/routes.mjs`); when the a2 launch comes after the gap ended, the ▶ Launch check starts a2 itself and the timer is not tested. A 10 s gap leaves room for a slow first-start wait under load, and the new assert fails (it never passes by mistake) when the a2 launch came too late. The test sets `DASH_QUEUE_MS: '60000'` and asks for no ticks (`DASH_TEST_TICK=1` has no queue timer), so after a held ▶ Launch check only the gap timer can start a2 within the 30 s wait. Cost: about 8.5 s more run time for this test.
- **The second-start waits use `WAIT_MS`.** The waits `3000 + 2 * TICK + 5000` in the gap test become `WAIT_MS`. Reason: the wait only bounds the test; the time of the start is proven by the server times, and the q-gap-timer test proves the start comes soon after the gap.
- **No production change.** `core/launch-gate.mjs` and `features/launch/routes.mjs` stay as they are. Reason: the ticket proves the defect is in the test (the file alone passes 25 of 25; the gap is correct).
- **The helpers stay local to the test file.** The start log script and its reader live in `watcher-launch-queue.test.mjs`, not in `watcher-helpers.mjs` (795 lines, `wc -l`, near the 800-line limit of `apps/dashboard/AGENTS.md`). Reason: only these two tests use them.
- **No changelog entry.** The PR gets the `no-changelog` label. Reason: a test-only fix ships nothing a reader sees (`.claude/skills/changelog-entry/SKILL.md`, "If the change ships nothing a reader cares about").

## Hard rules

- Restart after dashboard changes: kept. The changed file is under `apps/dashboard/features/`, which the rule names, so the run report lists `npm run restart` under Open items, for after the merge lands in the main checkout (step 7). The run does not restart from its worktree. The restart changes nothing in the service: `server.mjs` and the page do not import the test file.
- No npm dependencies: kept; the fake launcher uses `tr` and `printf`, the test uses Node built-ins.
- Public repo: no private data: kept; made-up slugs and temp folders only.
- Global rules affect every project: not touched; no root `CLAUDE.md` or `skills/` change.
- Never stop processes by name: kept; the tests stop their servers with `stop(s2)` (by the child process), unchanged.
- Tests for logic changes: no logic change; the change is the test itself. A revert check (Tests) proves that the new asserts fail when the gap is gone.
- Docs: current state only: no doc changes.

## Contracts

None. The tests read `launch-last.json` (`{ at }`, written by `noteStart()` with `writeJsonFile()` in `server.mjs`, pretty-printed JSON) only through the fake launcher; no format changes.

## Reference implementation

- Closest existing pattern: `RUNNING_SCRIPT` in `apps/dashboard/features/watcher/watcher-helpers.mjs`: `PIPE_SCRIPT` plus one extra shell line, passed to `makeRepo(name, { script })`.
- Files read end to end: `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs` (the two gap tests and the `DASH_QUEUE_MS=0` test), `apps/dashboard/features/watcher/watcher-helpers.mjs` (`envFor()`, `until()`, `tick()`, `settle()`, `makeRepo()`, `argsOf()`, `RUNNING_SCRIPT`, `launchOf()`, `inLineWith()`, `launchIn()`), `apps/dashboard/features/launch/routes.mjs` (`runLauncher()`, `loadLast()`, `noteStart()`, the start part of `queueTick()`, `queuedLaunch()`, the `/api/resume` row), `apps/dashboard/core/launch-gate.mjs` (`gateCheck()`).
- Mirror: `RUNNING_SCRIPT` (`PIPE_SCRIPT` + a line) → `START_SCRIPT` in the test file (`PIPE_SCRIPT` + a line that appends the start time and the arguments to `starts.log`); `argsOf(root)` → `startsOf(root)` (reads `starts.log` as `[{ at, args }]`) and `startOf(root, prefix)` (one start, found by its arguments).
- Deviations: the new script and reader are local to the test file, not exported from `watcher-helpers.mjs` — the helper file is at 795 lines and only one test file uses them.

## Affected files

- `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs` — modified: a start log for the fake launcher, server-time gap asserts and a tolerant reason check in the two gap tests

## Wiring & registration

No new wiring — no model, module, route, queue or cross-module provider. The test file is already in the `npm test` file list (it ends in `.test.mjs` under `apps/dashboard/features/`).

## Breaking changes

None. `inLineWith()`, `argsOf()` and `PIPE_SCRIPT` keep their behaviour; other tests that use them do not change.

## Steps

1. In `apps/dashboard/features/watcher/watcher-launch-queue.test.mjs`, after the import line, add:
   - `START_SCRIPT`: `PIPE_SCRIPT` plus one shell line that appends `<launch-last text with spaces and newlines removed> <all arguments>` to `starts.log` beside the script: ``printf '%s %s\n' "$(tr -d ' \n' < "$HOME/.claude/pipeline-dashboard/launch-last.json")" "$*" >> "$(dirname "$0")/starts.log"``. Inside the JS template literal write each `\n` as `\\n`, as `RUNNING_SCRIPT` in `watcher-helpers.mjs` does, so the shell gets the two characters `\n`. The launcher runs with the server's `HOME` (`envFor()` sets `HOME: h`, `runLauncher()` passes `ctx.ENV`), and `noteStart()` writes the file before `runLauncher()` spawns, so the line holds this start's server time. `PIPE_SCRIPT` exits on `--describe` before this line, so mode reads add no line.
   - `startsOf(root)`: reads `<root>/.claude/scripts/starts.log` (empty list when missing), splits it on `\n` and drops only empty lines (no whole-file `.trim()` as in `argsOf()`, and no trim at the start of a line). Each line splits at its first space into the time word and `args` (the rest of the line). `at` is `JSON.parse(<time word>).at` inside a try/catch; a parse error, a value that is not an object or an `at` that is not a number gives `NaN` (a missing `launch-last.json` gives an empty time word and a line that starts with a space). So a broken start line fails the gap assert with its own message and does not throw or wait.
   - `startOf(root, prefix)`: the first entry of `startsOf(root)` whose `args` starts with `prefix`, or `undefined`. The tests find each start by its arguments, never by its place in the log (two launchers can append in either order).
   - `gapWait(name, slug, done, p)`: a `settle()` on port `p` that, on each try, reads `launchOf(name, slug, p)`; when its state is `queued`, it pushes the reason into a list; it returns the list when `done()` is true. The caller asserts that every reason in the list is `null` or matches `/^next start in \d+ s$/` (`queuedLaunch()` in `features/launch/routes.mjs` gives `reason: null` after an open gate check; any other reason fails, a missed state passes). One doc comment line each, in ASD-STE100.
2. In the test `launch queue: the gap between two starts, and a resume closes the gap too`: pass `script: START_SCRIPT` to `makeRepo('q-gap', …)`. In the first-start wait `settle(…, 'the first start', WAIT_MS, p2)` keep the label, the time and the port, and change only its check from `argsOf(root).length === 1` to `startOf(root, '--to-pr g1.md')`, so a g2 start before the first look does not make the wait time out. Replace `const t1 = Date.now();`, the `inLineWith('q-gap', 'g2', …)` call, the second-start `settle(…, 3000 + 2 * TICK + 5000, p2)` and the assert `Date.now() - t1 >= 2000` with: `const seenG2 = await gapWait('q-gap', 'g2', () => startOf(root, '--to-pr g2.md'), p2)` (the wait reads the start log, which the launcher writes after `args.log`; the name `seenG2` does not hide the imported `seen`); assert each reason in `seenG2` is null or has the gap form; with `g1 = startOf(root, '--to-pr g1.md')` and `g2 = startOf(root, '--to-pr g2.md')`, assert `g1.at !== g2.at` (message: a launcher read a later start, the machine is too slow for this test) and `g2.at - g1.at >= 3000` (message: the second start waited the gap). Change the `argsOf(root)` deep-equal assert after the wait to compare the sorted lists (`[...argsOf(root)].sort()` against the sorted expected list), so it does not depend on the order in which the launchers append; the start order is proven by the server times.
3. In the same test, after the resume: replace `const tr = Date.now();`, the `inLineWith('q-gap', 'n', …)` call, the start-after-gap `settle(…, 3000 + 2 * TICK + 5000, p2)` and the assert `Date.now() - tr >= 2000` with: the existing wait for the resume becomes `startOf(root, '--resume r')`; `const seenN = await gapWait('q-gap', 'n', () => startOf(root, '--to-pr n.md'), p2)`; assert each reason is null or has the gap form; with `r = startOf(root, '--resume r')` and `n = startOf(root, '--to-pr n.md')`, assert `r.at !== n.at` (same message as step 2) and `n.at - r.at >= 3000` (message: n waited the gap after the resume). Keep the `launch-last.json` assert of the resume.
4. In the test `launch queue: a check that only the gap holds checks again when the gap ends, not one queue interval later`: pass `script: START_SCRIPT` to `makeRepo('q-gap-timer', …)`; change `DASH_LAUNCH_GAP_MS` from `'1500'` to `'10000'` (Decisions taken for the owner); change the first-start wait to `until(() => startOf(root, '--to-pr a1.md'), 'the first start')`; replace `const t1 = Date.now();` with `const asked = Date.now();` directly before the `launchIn('q-gap-timer', ['a2'], …)` call; change the wait for the second start to `until(() => startOf(root, '--to-pr a2.md'), 'the start when the gap ends', 30000)`; replace `Date.now() - t1 >= 1000` with, for `a1` and `a2` found by `startOf()`: `asked - a1.at < 5000` (half the gap, so the ▶ Launch check of the request has 5 s to run while the gap still holds; message: the a2 launch came after the gap ended, the machine is too slow for this test; the test and the server read the same clock), `a1.at !== a2.at` and `a2.at - a1.at >= 10000` (message: a2 waited the gap). Change the `argsOf(root)` deep-equal assert to compare sorted lists, as in step 2. Keep the comment that says the queue interval is 60 s.
5. Run `node --test apps/dashboard/features/watcher/watcher-launch-queue.test.mjs` (alone, no other test run at the same time). Then run the load check of How to verify.
6. No changelog entry: the PR gets the `no-changelog` label (Decisions taken for the owner).
7. In the run report, list under Open items: `npm run restart` after the merge lands in the main checkout (Hard rules, Restart after dashboard changes).

## Tests

### Unit tests

- The two changed tests are the tests. `the gap between two starts…` proves with server times that g2 starts >= 3000 ms after g1 and that n starts >= 3000 ms after the resume of r, and that every queued state seen has the gap reason. `a check that only the gap holds…` proves that the a2 launch came in the first half of the 10 s gap, and with server times that a2 starts >= 10000 ms after a1, within 30 s while the queue interval is 60 s and the test asks for no ticks.
- The reason text itself (`next start in 12 s`) stays proven by `apps/dashboard/features/launch/launch-gate.test.mjs` (`gateCheck` with `lastStartAt: NOW - 18000`).
- Revert check (for `/test-review`): in `core/launch-gate.mjs` `gateCheck()`, comment out the line `if (now - last < gapMs) return …`; both changed tests must fail on the server-time asserts. Put the line back byte for byte.
- Revert check 2 (the gap timer): in `features/launch/routes.mjs` `startFromLine()`, comment out the line `setTimeout(queueTick, rest + 100).unref();` (keep its `if` valid, for example by replacing the line with `{}`); `a check that only the gap holds…` must fail on its 30 s wait for a2 (no tick, a 60 s queue interval). Put the line back byte for byte.
- Would the tests pass without the feature? No: without the gap, the start times differ by much less than 3000 ms (10000 ms in the timer test), so the asserts fail; without the gap timer, a2 does not start within 30 s.

### End-to-end tests

- None: no endpoint changes. The tests already drive the real server over HTTP (`/api/launch`, `/api/resume`, `/api/test/tick`).

### Harness constraints

- The start time comes from `launch-last.json` as the fake launcher reads it. If a launcher process ran its `tr` more than one gap (3 s; 10 s in the timer test) after its own start, it would read the next start's time. The `at !==` assert then fails with a message that names a too-slow machine; the test never passes by mistake. The file holds only the last start, so the test cannot read it after the fact, and a server-side record per start would need a production change (out of scope, decision "No production change"). A test of a delayed launcher is not possible without such a change: the harness cannot hold a spawned launcher.
- The waits read the start log, not `args.log`: `PIPE_SCRIPT` writes `args.log` first, so an `args.log` line can be there before its `starts.log` line.
- Each start is found by its arguments (`startOf()`), not by its place in the log, and the `argsOf()` lists are compared sorted: two launchers can append in either order.
- The timer test can prove the timer path only when its ▶ Launch check of a2 runs while the gap holds. The test proves that the request came in the first 5 s of the 10 s gap; it cannot see when the server ran that check. A check delayed by more than 5 s would start a2 itself; on a calm machine (and in the revert check) the timer path runs.
- The tests cannot force a slow tick. The load check in How to verify (`scripts/test-cost.mjs --busy`) gives the evidence that the tests pass under CPU load.

### AI output

None.

## Browser test

None — test-only change, no screen changes.

## How to verify

```bash
node --test apps/dashboard/features/watcher/watcher-launch-queue.test.mjs
node scripts/test-cost.mjs --busy 24 apps/dashboard/features/watcher/watcher-launch-queue.test.mjs
node --test apps/dashboard/features/launch/launch-gate.test.mjs
```

The test-cost run must show the file with no `not ok` line. Run each command alone, one after the other (`apps/dashboard/AGENTS.md`, "Run the server test files one at a time").
