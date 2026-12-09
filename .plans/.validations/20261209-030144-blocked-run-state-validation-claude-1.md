**Validation round:** 1

## Plan validation: 20261209-030144-blocked-run-state.md

**Verdict:** APPROVE WITH CHANGES

The symbols, signatures, sections and commands that the plan names exist as stated. The watcher can reach a lost run: `watchProject()` builds `next.outcomes` from `listPlans()` (server.mjs:3891, 3929). One blocking gap: a `CLEANED` or `unknown` report would be marked as a lost session. Several should-fix items concern flapping, the conductor burst, the test set-up and the browser test.

### Verified facts (no finding)

- `outcomeOf()` server.mjs:477-479 maps `BLOCKED|FAILED|ENDED` to `failed`; anything else that is not final gives `running`.
- `pipelineRunInfo(proj, slug)` server.mjs:533-546 reads the report in a local `content` and does not return it. Step 2's two options are both possible. `pipelineLive()` is at server.mjs:588-593. `pidAlive()` is at server.mjs:601 (module scope). `psCommand()` is at server.mjs:3065 (module `const`, sync `execFileSync` with a 5 s timeout). `lockState()` is at server.mjs:3082-3096 (dead PID, or a changed command, is stale; a null `ps` says nothing). All are module-level `const`s. `listPlans` runs at request or tick time, after module init, so there is no TDZ problem.
- The plan row: `key = proj.name + '/' + slug` (server.mjs:716). `launches` (server.mjs:1000) and `chats` (server.mjs:4888) use the same key form (server.mjs:1005, 738, 753). `reportAt` is read after `run`/`live` (server.mjs:726-727).
- `CRASH_FREE_MS` server.mjs:3035 (60 s). `STALE_RUN_MS` server.mjs:3023 (30 min). `redact` is imported from watch.mjs (server.mjs:39; watch.mjs:175). `notifyParts` server.mjs:3165. `note()` is in `watchProject()` at server.mjs:4087, and the run-outcome ring is at server.mjs:4091-4096. `bySlug` has `reportAt` (server.mjs:3893), so the `LOST_RING_MS` check of step 4 can read it.
- `outcomeEvents` watch.mjs:85-94 and `runningCount` watch.mjs:100-105 are as described. `planStep` groups.mjs:116-129 is as described.
- `eventLine` conductor.mjs:110 (run-outcome case at :119) and `val()` :94 with `VALUE_MAX = 200` (:42). `conductorSkips` is at :178. The `introText` sentence is at conductor.mjs:309. The test at conductor.test.mjs:151 checks only the prefix `'Write to the owner only for a merge'`, so the new wording passes.
- `checkAlerts` app.js:5603, `serverRings` app.js:5586-5587, `outOf` app.js:399.
- The pid line: `.claude/scripts/auto-pipeline.sh:696` `echo "- $(now) — pipeline session started (pid $!)"`. `$!` is the backgrounded `{ … } &` subshell (auto-pipeline.sh:654-695). That subshell lives through the whole fresh-session chain, `mark_ended_if_unfinished`, `compact_session` and the VS Code copy. Its `ps` command is the forked bash argv. The dashboard starts it as `bash <root>/.claude/scripts/auto-pipeline.sh …` (server.mjs:1010), so it contains `auto-pipeline`. The template has the same line (templates/core/dot-claude/scripts/auto-pipeline.sh:840). A full suite or a check-slot wait between sessions (parent Plans item 1) runs inside that live subshell, so it is never marked lost.
- `mark_ended_if_unfinished` auto-pipeline.sh:186-194 writes the ENDED status and the `headless session exited (exit code <n>)` line as the plan quotes.
- The notifier log line format matches watcher.test.mjs:996 (`-title web19 · run failed -subtitle a -message FAILED: test -open`). `DASH_TEST_TICK`, `settle()`, `quiet()` and `envFor()` exist (watcher.test.mjs:119-188).
- `grep -c permission_denials` on the named log gives 15, as the plan says. `grep -c '"type":"result"'` also gives 15.
- The docs sections exist: plans-dashboard.md:115, :394, :591 (run-outcome row), :671.
- Every "How to verify" command has an allow rule in `.claude/settings.json`: `Bash(node --test*)` :37, `Bash(node .claude/scripts/changelog-validate.mjs*)` :45, `Bash(node .claude/scripts/check-slot.mjs *)` :35. No deny rule matches. The browser-test dashboard command matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW` (auto-pipeline.sh:68), but only when `DASH_PORT=` comes first; a `HOME=…` prefix before it would not match.
- `npm test` globs `apps/*/test/*.test.mjs` (package.json:9), so the new `blocked.test.mjs` runs.
- Shared files: the compaction plan (`.plans/20261209-024005-compaction-inside-a-step.md`) changes only the template `auto-pipeline.sh`, `compact-hooks.mjs`, skills and tests. It does not touch server.mjs, watch.mjs, conductor.mjs, app.js or docs/plans-dashboard.md, so the two plans share no file. Neither does `.plans/20261209-025957-finish-without-second-suite.md` (launcher and skills only).

### Blocking issues

- [Edge case / wrong data] A `CLEANED` or `unknown` report becomes a "lost session". Evidence: `--cleanup` stamps `## Status: CLEANED — …` and deletes the `**Outcome**:` line (auto-pipeline.sh:810-811). `outcomeOf('CLEANED …')` gives `running` (server.mjs:477-479). The old `pipeline session started (pid n)` line stays, and its PID is dead. Step 2 only checks `run.outcome === 'running'`, and step 1 `blockedOf` only checks "outcomeOf() would give running". So a cleaned run whose plan is still in `.plans/` (a verify-mode or abandoned run, or the time between cleanup and the pull) would show `BLOCKED: lost session`. It would ring "run blocked" when the report changed in the last 24 h, and it would send a `run-outcome failed` event to the conductor. A report with no Status line (`status: 'unknown'`, server.mjs:538) has the same problem. The rest of the code treats both as "no run": `NO_RUN_RE = /^(CLEANED|unknown)/` (groups.mjs:8) and `runningCount` (watch.mjs:103). Fix: in step 2 (and in `blockedOf`), do not compute `gone` or `lost` when the status matches `/^(CLEANED|unknown)/`. Add a `blockedOf` unit case `CLEANED — … + gone: true → null`.

### Non-blocking concerns

- [Edge case] The lost state can flap and ring twice. The guards of step 2 are checked on every state build: a busy chat, a `starting` launch, and a `ps` that fails for a live but reused PID. When one of them holds, the run goes back to `RUNNING`/`running`. Example: the owner opens the plan chat on a lost run to ask what happened. The chat is busy (`chats.get(key).busy`), so the status goes back to `RUNNING`. `outcomeEvents` sends `running (was failed)`, which `conductorSkips` does not skip (conductor.mjs:178-179). The chat ends, the run goes back to lost, and the server rings "run blocked" again, because `e.previous !== e.outcome` (server.mjs:4094). Suggestion: once a run is lost for a given report pid, keep it lost until the last pid line or the status changes. For example, keep it in memory per `key + pid`, or skip the event when the only change is lost → running with the same pid. Add a watcher test case for it.
- [Edge case] The chat guard misses background tasks. The row's own `chatting` is `chats.get(key)?.busy || chats.get(key)?.bg.size` (server.mjs:753), but step 2 checks only `busy`. `pipelineLive()` is false while the plan chat owns the worktree (server.mjs:592). So a plan chat with a background task (for example a full suite) that continues a `RUNNING` run is marked lost. Use the same `busy || bg.size` test.
- [Edge case] The lost rule uses the wrong outcome for some statuses. `blockedOf` uses "outcomeOf() would give running", but step 2 gates on `run.outcome`, which comes from the report's Outcome line (server.mjs:544). `outcomeOf('VERIFIED…')` gives `needs-you` (server.mjs:478), but in commit/pr mode the launcher writes Outcome `running` for VERIFIED (auto-pipeline.sh:165). A launcher that dies after VERIFIED in pr mode is therefore never lost. Pass `outcome: run.outcome` into `blockedOf` and test `outcome === 'running'` there.
- [Edge case] Old lost runs still reach the conductor. `LOST_RING_MS` stops the Mac notification only. `addEvents` still queues the `run-outcome failed` event with `blocked` for the conductor (server.mjs:3138-3144). The new `introText` tells the conductor to "write to the owner at once" for a blocked run. On the first tick after the update, every old dead `RUNNING` report sends a burst of owner messages. Suggestion: mark the event (for example `blocked.old: true`, or leave out `blocked` for lost runs older than `LOST_RING_MS`). Make `eventLine`/`introText` say that an old lost run is not urgent, or keep such events out of the queue.
- [Tests] The watcher test set-up cannot work as written. `outcomeEvents(null, …)` gives no events on the first tick (watch.mjs:86). If the lost or 25-hour report is written with a dead PID and an old mtime before the first tick, the baseline is already `failed`, and no `run-outcome` event follows. Spell out the order: register, write the report fresh (younger than 60 s, or without the pid line), wait for the baseline (`settle(() => watchJson(name)?.outcomes)`, as watcher.test.mjs:986), then stop the child, `utimesSync` back, and `settle()`. For the "rings nothing more" and "no line for that plan" checks, use `await quiet()` before reading the notify log (apps/dashboard/AGENTS.md, "Watcher tests ask for ticks").
- [Tests / harness rules] The test project name collides. The Hard rules name `web19` as a test project, but watcher.test.mjs:981 already uses `makeRepo('web19', …)` in the same file and server. Use new unique names. Remove each registered project with `unregister()` in a `finally` (apps/dashboard/AGENTS.md, "A server test removes the projects it registers"); the plan names only the child-PID `finally`.
- [Tests for logic changes / Affected files] The page change has no test. The plan changes `serverRings()`, but `apps/dashboard/test/dashboard.test.mjs:5086-5104` tests `serverRings()`. It cuts the code out with `/^const serverRings = [\s\S]*?;$/m`, so the new version must stay one statement that ends with `;`. Add a `'Run blocked'` case there, and add the file to Affected files and to How to verify (`node --test apps/dashboard/test/dashboard.test.mjs`).
- [Browser test] The toast comparison cannot happen. `checkAlerts()` alerts only on a `live`/`starting` → not-live change (app.js:5606-5611). The browser-test data are two static reports with no live process, so no toast shows, in the old code or the new. For a real lost run, the live→not-live change comes about 60 s before `run.blocked` is set, so the toast says "Run finished" (outcome still `running`), never "Run blocked". Either drop the toast from "What to compare", or describe how the test makes the change (a live process that is stopped by PID, for the permission plan only). Also say that a fixed made-up PID that can never be alive (above the macOS PID limit, for example `999999`) is enough for the lost report, so no process needs to be killed.
- [Edge case] A reused PID can belong to another launcher. When the dead launcher's PID is reused by another run's `auto-pipeline.sh` subshell (another plan), `sessionGone` gives false, and the run stays running for 30 min (then `planStep` shows `failed`). Suggestion: also check that the command line contains the slug (`<slug>.md` for a launch, `--resume <slug>` for a resume).
- [Performance] `psCommand()` blocks the event loop. It is a synchronous `execFileSync('ps', …)` with a 5 s timeout (server.mjs:3065-3068). Step 2 calls it on each state build for each non-live `running` plan whose PID is alive: a full suite or check-slot wait between chain sessions, and every reused PID. Suggestion: read the command from the shared async `processLines()` (server.mjs:579-583) in a pid→command form, or cache the result per pid for a few seconds.
- [Clarity] The `reason` text is unclear. "<status text after "BLOCKED">" would keep the `: ` or ` — ` separator, but the e2e test expects `-message permission denied for …` with no leading `:`. Say that `blockedOf` strips `^BLOCKED\s*[:—–-]?\s*`.
- [Clarity] Step 2 leaves a design choice open ("return it … as a non-enumerable field, or read the report once in the row"). Pick one. A non-enumerable field on `run` stays out of the JSON, but `{ ...run }` copies drop it. Also, `resumeFlag()` (server.mjs:1048) calls `pipelineRunInfo` too.
- [Clarity] `lastDenial` must give null when the last `"type":"result"` line does not parse (the log also holds plain launcher output). Step 1 says null only for "none or cannot be read".
- [Clarity] Step 4 must not fall back to the "run failed" note for an old lost run. For a lost run older than `LOST_RING_MS`, say that nothing rings: no "run blocked" and no "run failed".
- [Not verified] Ticket orangeGoran/claude-config#104 was not opened (`gh issue view 104` would prove that it exists and matches).
- [Scope] Parent Plans item 5 still says "not written yet" (parent plan line 111). The plan leaves that edit to "lead chat 1", which is acceptable. Merge risk: the written plan 3b of the dashboard split (`.plans/20261206-210252-dashboard-routes-github.md`) also edits server.mjs.

### Edge cases the plan should address

- A `CLEANED` or `unknown` report with an old pid line (blocking, above). It must never be lost.
- The owner opens the plan chat on a lost run, or a plan chat with a background task continues a run. There must be no flap and no second ring.
- A resume started from a terminal, while its preflight (install, worktree checks) runs for more than 60 s before `resume requested` is written: the run stays lost until the new pid line is written. That is acceptable, but document it.
- A launcher that dies at `VERIFIED` in pr/commit mode (Outcome `running`).
- A report from before the pid lines existed: `sessionPid` gives null, so the run is never lost. The existing tests without a pid line (watcher.test.mjs:983, dashboard.test.mjs:2604) stay unchanged. Document that such runs keep the 30-minute `planStep` rule.
- PID reuse by another plan's launcher subshell.
- The first tick after the update with many old dead runs: Mac notifications are guarded, but the conductor queue is not.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `serverRings` has a test consumer (dashboard.test.mjs:5086) that is not listed
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint); the watcher tests need the baseline order fixed
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the `serverRings`/`checkAlerts` change has no test
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261209-030144-blocked-run-state.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Never mark a report as a lost session when its status matches /^(CLEANED|unknown)/: skip the gone check in step 2 and return null in blockedOf for those statuses, and add the blockedOf unit case "CLEANED — … + gone: true → null". (evidence: .claude/scripts/auto-pipeline.sh:810-811 stamps CLEANED and deletes the Outcome line; apps/dashboard/server.mjs:477-479 gives `running` for it; apps/dashboard/groups.mjs:8 NO_RUN_RE; apps/dashboard/watch.mjs:103)

SHOULD FIX:
1. Keep a lost run lost until its last pid line or its status changes, so that a busy chat, a failed ps or a starting launch does not flip it back to running and ring "run blocked" a second time; add a watcher test for it. (evidence: apps/dashboard/server.mjs:4094 rings on every outcome change; apps/dashboard/conductor.mjs:178-179 does not skip "running (was failed)")
2. Use the same chat test as the row's `chatting`: `chats.get(key)?.busy || chats.get(key)?.bg.size`. (evidence: apps/dashboard/server.mjs:753, :592)
3. Pass `outcome: run.outcome` into blockedOf and decide "lost" on it, not on outcomeOf(status), so a launcher that dies at VERIFIED in pr/commit mode is lost too. (evidence: apps/dashboard/server.mjs:478, :544; .claude/scripts/auto-pipeline.sh:165)
4. Keep lost runs older than LOST_RING_MS from asking the conductor for an at-once owner message: mark the event as old, or leave `blocked` out of it, and make eventLine/introText reflect that. (evidence: apps/dashboard/server.mjs:3138-3144; apps/dashboard/conductor.mjs:309)
5. In the watcher tests, write the report fresh first, wait for the outcomes baseline (as watcher.test.mjs:986), then stop the child, set the mtime back and settle(); use quiet() before every "no notification" check. (evidence: apps/dashboard/watch.mjs:86; apps/dashboard/AGENTS.md "Watcher tests ask for ticks")
6. Use new unique project names in the new watcher tests (not web19) and unregister() each in a finally. (evidence: apps/dashboard/test/watcher.test.mjs:981; apps/dashboard/AGENTS.md "A server test removes the projects it registers")
7. Add a 'Run blocked' case to the serverRings test, list apps/dashboard/test/dashboard.test.mjs in Affected files and Breaking changes, add `node --test apps/dashboard/test/dashboard.test.mjs` to How to verify, and keep serverRings one statement ending with `;`. (evidence: apps/dashboard/test/dashboard.test.mjs:5086-5104)
8. Fix the Browser test: checkAlerts toasts only on a live→not-live change, so static reports show no toast and a lost run toasts "Run finished". Drop the toast claim or describe the live process that the test stops by PID; use a made-up PID that can never be alive (for example 999999) for the lost report. (evidence: apps/dashboard/page/app.js:5606-5611)
9. Also require the slug in the launcher's ps command line (`<slug>.md` or `--resume <slug>`), so a PID reused by another plan's launcher counts as gone. (evidence: .claude/scripts/auto-pipeline.sh:696, :873; apps/dashboard/server.mjs:1010)
10. Avoid a synchronous ps per plan per state build: read the command from the shared async processLines() or cache it per pid. (evidence: apps/dashboard/server.mjs:3065-3068, :579-583)
11. Say that blockedOf strips `^BLOCKED\s*[:—–-]?\s*` for the reason; that lastDenial gives null when the last result line does not parse; that an old lost run rings nothing (no "run failed" fallback); and pick one of the two report-read options in step 2. (evidence: plan step 1, step 2, step 4; apps/dashboard/server.mjs:533-546, :1048)

ADD THESE EDGE CASES:
- CLEANED / unknown report with an old pid line → never lost.
- The owner chats on a lost run, or a plan chat with a background task continues a run → no flap, no second ring.
- A terminal resume whose preflight runs for more than 60 s before "resume requested" → stays lost until the new pid line (document it).
- A launcher that dies at VERIFIED in pr/commit mode → lost.
- A report from before the pid lines → never lost; the 30-minute planStep rule still applies.
- PID reuse by another plan's launcher subshell.
- The first tick after the update with many old dead runs → no Mac burst and no conductor burst.

Do not change anything the validation did not flag.
```
