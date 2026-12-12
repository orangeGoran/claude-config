**Validation round:** 1

## Plan validation: 20261212-014309-launch-gap-test-load-safe.md

**Verdict:** APPROVE WITH CHANGES

The root cause and the fix are correct, and every claim I checked holds. One real race stays: the wait conditions read `args.log`, but the assertions read `starts.log`. The fake launcher writes `starts.log` after `args.log`, so on a busy machine an assertion can read a line that is not written yet. The fix is small: wait on `startsOf(root)` instead of `argsOf(root)`.

### Blocking issues

- [Edge cases / flaky test] The waits end on `args.log`, but the asserts read `starts.log`, which the launcher writes later. `PIPE_SCRIPT` appends to `args.log` as its last line (`apps/dashboard/features/watcher/watcher-helpers.mjs:111`: `echo "$*" >> "$(dirname "$0")/args.log"`). The plan's `START_SCRIPT` is `PIPE_SCRIPT` plus one line *after* it (plan Step 1), and that line forks `tr` and then appends to `starts.log`. Step 2 waits for `() => argsOf(root).length === 2` and then reads `startsOf(root)[1].at`. Step 3 waits for `argsOf(root).includes('--to-pr n.md')` and then looks for the `--to-pr n.md` line in `startsOf(root)`. Step 4 waits for `until(() => argsOf(root).length === 2, …)` and then reads `startsOf(root)[1].at`. On a busy machine (the case this ticket is about), the test can see the second `args.log` line before the launcher has run `tr` and written the matching `starts.log` line. Then `startsOf(root)[1]` is `undefined`, and the test fails with a TypeError. This is the same kind of race the plan is meant to remove. Fix: make every "done" condition read the start log. For example, `() => startsOf(root).length === 2` in Steps 2 and 4, and `() => startsOf(root).some((s) => s.args.startsWith('--to-pr n.md'))` in Step 3. Keep the `argsOf(root)` deep-equal asserts after the wait: `args.log` is written first, so it is complete by then. Another option: write the start line before the `args.log` echo, by putting it into `PIPE_SCRIPT` with a string replace. The new wait is simpler.

### Non-blocking concerns

- [Edge cases] Steps 2 and 4 take the start lines by position (`startsOf(root)[0]` and `[1]`). If the first launcher is slow and appends after the second, the difference is negative, and the test fails for no real defect. Step 3 already finds lines by their `args`. Suggestion: do the same in Steps 2 and 4 (`--to-pr g1.md` / `--to-pr g2.md`, `--to-pr a1.md` / `--to-pr a2.md`).
- [Edge cases] The launcher reads `launch-last.json` when its `tr` runs, not when the server spawns it. Harness constraints say: if that read comes more than one gap after the start, the test fails and does not pass by mistake. That is right, but it is still a small flake source on a loaded machine. The window is 3 s for g1 and r, and 1.5 s for a1; a1 already wrote `args.log` before a2 goes in line, so a1 is safe in practice. Suggestion: name this remaining risk in Harness constraints. Putting the start line first in the script (see the blocking item) also makes the window smaller.
- [Edge cases] `gapWait` saves the reason of every queued state, and the caller asserts that each matches `/^next start in \d+ s$/`. `queuedLaunch()` gives `reason: null` when the last gate check found the gate open (`apps/dashboard/features/launch/routes.mjs:513-515`). I found no path in these two tests where g2 or n shows as queued after an open check: `runTestTick()` waits for the queue check and `busy()` (`apps/dashboard/server.mjs:382-388`), and the watcher's gate check (`apps/dashboard/features/watcher/watcher.mjs:249`) runs only for plans with a Waits-for line. Still, a null reason is not a wrong gap. Suggestion: assert `r == null || /^next start in \d+ s$/.test(r)`, or save only non-null reasons. Then a harmless null does not fail the run. The server-time asserts still catch a missing gap.
- [Discrepancy] Decision 2 says the 30 s wait "still proves the start came from the gap timer and not from the 60 s queue interval". With `DASH_TEST_TICK=1`, the server has no queue interval at all (`apps/dashboard/features/watcher/watcher.mjs:442`: `if (TEST_TICK) return;`, before `setInterval(launch.queueTick, QUEUE_MS)` at :443). So `DASH_QUEUE_MS: '60000'` in that test has no effect. The 30 s wait is safe for another reason: without the gap timer (`routes.mjs:430`), a2 never starts. Suggestion: fix the reason in Decision 2. The existing test comment at `watcher-launch-queue.test.mjs:107` has the same wrong reason. Keeping it is out of scope, but the plan should not repeat it as proof.
- [Reference implementation] `RUNNING_SCRIPT` escapes the shell newline as `\\n` inside its JS template literal (`watcher-helpers.mjs:536`). The plan's line `printf '%s %s\n' … tr -d ' \n'` written as-is in a template literal puts real newlines inside the single quotes. That still works in bash, but it does not match the reference. Suggestion: say "escape `\n` as `\\n`, as `RUNNING_SCRIPT` does".
- [Edge cases] If `launch-last.json` is missing (`noteStart()` failed: `routes.mjs:297-298` only logs), the line is `" --to-pr g1.md"`. `JSON.parse` of the first word then throws, or reads `--to-pr`. Suggestion: `startsOf()` gives `at: NaN` for a line it cannot parse, so the `>=` assert fails with a clear message and not a parse throw.
- [Restart after dashboard changes] The hard rule names any change under `apps/dashboard/features/`, and this test file is there. The plan's reason ("the service does not load test files") is true. But a strict rule audit in `/skill-4-verify` can still flag the missing restart line. Suggestion: write "the run lists no restart: a test file is not loaded by the service", or add the restart under Open items to be safe.
- [Hard rules] Line 44 says the fake launcher uses `tr` and `cat`. The script in Step 1 uses `tr`, `printf` and `dirname`, but no `cat`. This is minor.
- [How to verify] `grep -n "startsOf(root)"` proves only that the text is in the file, not that an assert uses it. It can fail (the helper definition `const startsOf = (root) =>` does not hold the text `startsOf(root)`), so it is acceptable. The real proof is the test run and the revert check.

### Edge cases the plan should address

- The second `args.log` line is visible before its `starts.log` line (the blocking item). Under load this is the most likely new failure.
- Start lines are appended out of order when the first launcher is slower than the second.
- A queued state with `reason: null` in `gapWait` (gate open at the last check).
- A start line with an empty or bad time field (`launch-last.json` missing).
- A launcher whose `tr` runs more than one gap after its start: it reads the time of the next start, and the test fails. It does not pass by mistake, but the plan should name it as a remaining flake risk.

### What I checked and found correct

- `noteStart()` runs before `runLauncher()` in both start paths: the queue path writes at `apps/dashboard/features/launch/routes.mjs:471` and then calls `launchPipeline()` → `runLauncher()` at :472/:112. `/api/resume` writes at :622 and runs the launcher at :623.
- The launcher's env carries the test server's HOME: `runLauncher()` spawns with `env: { ...ctx.ENV, … }` (`routes.mjs:67`), `ENV = { ...process.env, … }` (`server.mjs:214-215`), and `envFor()` sets `HOME: h` (`watcher-helpers.mjs:119`). `CENTRAL = path.join(HOME, '.claude', 'pipeline-dashboard')` (`server.mjs:61,63`), so `$HOME/.claude/pipeline-dashboard/launch-last.json` is the right path.
- `writeJsonFile` pretty-prints with `JSON.stringify(o, null, 2) + '\n'` (`server.mjs:374`), so `tr -d ' \n'` gives `{"at":<n>}`, one word with no spaces.
- `PIPE_SCRIPT` exits on `--describe` before any later line (`watcher-helpers.mjs:111`).
- `makeRepo(name, { plans, pipeline, script = PIPE_SCRIPT })` exists (`watcher-helpers.mjs:210`). `argsOf`, `settle`, `until`, `launchOf`, `inLineWith`, `WAIT_MS` (60000) and `TICK` (300) exist as the plan describes (:25, :26, :154, :173, :226, :538, :539).
- `gateCheck()` has the quoted line `if (now - last < gapMs) return …` (`core/launch-gate.mjs:29`). The reason in a queued row is the plain `lastGate.reason` (`routes.mjs:514`), not `gateText()`, so the regex `^next start in \d+ s$` fits.
- Revert check: with line 29 commented out and a calm load file, the gate is always open. g2 starts on the next check (tens of ms after g1), and a2 starts at its `/api/launch` check, so both `>= 3000` and `>= 1500` fail. The server-time math holds: a start passes the gate only when `now - lastStartAt >= gapMs`, and `noteStart()` writes `Date.now()` after that check. `loadLast() !== gate.lastStartAt` (`routes.mjs:462`) stops a stale gate from starting.
- `launch-gate.test.mjs:36` proves `next start in 12 s` with `lastStartAt: NOW - 18000`.
- `watcher-helpers.mjs` is 795 lines and the test file is 509 lines (`wc -l`), so keeping the helpers local is justified.
- The changelog quote exists (`.claude/skills/changelog-entry/SKILL.md:21`).
- Allow rules: `Bash(node --test*)` (`.claude/settings.json:41`), `Bash(node scripts/test-cost.mjs*)` (`.claude/settings.json:53` and `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh:80`) and `Bash(grep *)` (`.claude/settings.json:25`). No deny rule matches (`.claude/settings.json:55-70`). `scripts/test-cost.mjs` accepts `--busy 24` (1 to 64, :219) and exits 1 when a file fails (:17). Both commands are rows of the AGENTS.md Commands table.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (minor: `\\n` escaping)
- [x] Breaking changes for changed symbols listed (consumer search done; no shared symbol changes)
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (N/A: no endpoint changes)
- [ ] Restart after dashboard changes respected (the reason is right; write it so the rule audit accepts it)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-014309-launch-gap-test-load-safe.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make every wait that comes before a startsOf() assert read the start log, not args.log. START_SCRIPT appends to starts.log after PIPE_SCRIPT has appended to args.log, so a second args.log line can be visible before its starts.log line. Step 2: gapWait done = () => startsOf(root).length === 2. Step 3: done = () => startsOf(root).some((s) => s.args.startsWith('--to-pr n.md')). Step 4: until(() => startsOf(root).length === 2, 'the start when the gap ends', 30000). Keep the argsOf(root) deep-equal asserts after the waits. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:111; plan Steps 1-4)

SHOULD FIX:
1. In Steps 2 and 4, find the start lines by their args (--to-pr g1.md / g2.md, --to-pr a1.md / a2.md), not by position [0]/[1], as Step 3 already does. Then an out-of-order append cannot give a negative gap. (evidence: plan Steps 2, 4)
2. In gapWait, accept a null reason: assert r == null || /^next start in \d+ s$/.test(r), or save only non-null reasons. queuedLaunch() gives null after an open gate check. (evidence: apps/dashboard/features/launch/routes.mjs:513-515)
3. Fix the reason in Decision 2: with DASH_TEST_TICK=1 the server has no queue interval at all, so the 30 s wait is safe because only the gap timer can start a2, not because the interval is 60 s. (evidence: apps/dashboard/features/watcher/watcher.mjs:442-443; routes.mjs:430)
4. In Step 1, say to escape the newlines in the shell line as \\n inside the JS template literal, as RUNNING_SCRIPT does. (evidence: apps/dashboard/features/watcher/watcher-helpers.mjs:536)
5. In Step 1, make startsOf() give at: NaN for a line whose first word is not valid JSON with a numeric at, so a missing launch-last.json fails the assert with its message and does not throw. (evidence: apps/dashboard/features/launch/routes.mjs:297-298)
6. In Hard rules, state the restart decision so the rule audit accepts it: the file is under apps/dashboard/features/, but the service does not load test files, so no restart and no Open item. Also drop "cat" from the No npm dependencies line: the script uses tr, printf and dirname. (evidence: AGENTS.md Hard rules; plan line 44)

ADD THESE EDGE CASES:
- The args.log line is visible before its starts.log line (the blocking item).
- Start lines are appended out of order when the first launcher is slower.
- A queued state with reason null in gapWait.
- A start line with an empty time field (launch-last.json missing).
- In Harness constraints, name the remaining flake risk: a launcher whose tr runs more than one gap after its start reads the next start's time, and the test fails.

Do not change anything the validation did not flag.
```
