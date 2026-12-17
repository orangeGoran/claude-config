**Validation round:** 1

## Plan validation: 20261217-145346-ab-round-1-same-plan.md

**Verdict:** NEEDS REWORK

### Blocking issues
- [Discrepancy / references] `codexRunUsage()` cannot do what steps 5 and 4 ask of it. — `apps/dashboard/features/insights/run-stats.mjs:87-133`: it returns only `{ sessions: [{ step, input, cached, output, total }], total, … }`. There is no file path, no prompt text and no start time per session (line 124), and it keeps only `originator === 'codex_exec'` sessions (line 102). — Step 5 says "`codexRunUsage(…)` filtered to the rollouts whose user prompt names the slug", and "the Codex rollouts that `codexRunUsage()` gives for the worktree" go to `testTime()`. Neither is possible with the return value, so the plan-session Codex count would hold other plans' validation rounds (wrong data), and `codexTestCalls()` would get no rollouts. — Fix: in `apps/ab-test/side-a.mjs`, add an own rollout finder that mirrors `dayFiles()` and `firstLine()` of run-stats.mjs (lines 46-76), returns `{ file, cwd, startMs, prompt }`, and filters by cwd, window and slug. Reuse `codexRunUsage()` only for the token totals of the run, or sum the `token_count` events of the files you selected yourself. If you change run-stats.mjs instead, list it in Affected files and Breaking changes, and change the Hard rules line "changes no file of `apps/dashboard/`". The restart rule then applies, and the report lists `npm run restart` under Open items.
- [Discrepancy / references] `loadSubagents()` gives no timestamps, so "the subagent transcripts in the window" cannot be filtered. — `.claude/scripts/run-usage.mjs:209-213`: each message is `{ id, tokens }` only. The function also takes session ids, not a time window. — In a lead chat that holds more than one plan, the subagents of the other plans would count (wrong data), and the side-a test "one [subagent] outside [the window] does not [count]" cannot pass. A headless run cannot extend run-usage.mjs either, because it lives below `.claude/`. — Fix: in side-a.mjs, read the subagent files of the plan session (`<projects>/<folder>/<sid>/subagents/agent-*.jsonl`) yourself, with the `timestamp` of each assistant line, and count one entry per message id inside the window. Remove `loadSubagents()` from the Wiring table, or keep it only for the file list.
- [Edge case / wrong data] The test-time split reads `[check-slot]` lines that the tool results often do not contain. — `.claude/scripts/check-slot.mjs:1037` (`WAIT_TAIL = 40`), `:1067` (a finished wait prints only the last 40 lines of the output file) and `:1070` (a wait that returns 124 prints only `wait: still running…`). `in line:` (`:1606`) and `started after` (`:1597`) are printed at the head of the output. — For each full run, and for each `one` run with more than about 40 lines of test output, neither line reaches a tool result. By Decisions ("0 when no `in line` line came", step 4) such a call then gets queue 0 and the full time as run time. That is the wrong answer to the owner's main question (wait against run). — Fix: give `queueSec` 0 only when the visible result text holds the call's start line (`<suite>: 1 ticket, …` or `part <i>/<n> started`) with no `in line` line before it. In every other case, mark the call `unsplit`. Also read the background output file when it still exists, and the Read tool results of that file. Add a test-time case: a wait result with only the last 40 lines and a `done: exit 0` line gives `split: false`, not queue 0.
- [Wiring] The `report` command can never run. — `apps/ab-test/ab.mjs:100` has `if (cmd !== 'status' && !ticket) return bad('--ticket is required');`, and `OPTIONS.report` (step 13) has no `ticket`. Steps 10 and 13 add only the OPTIONS entries and the branches. — Every `report` call exits 2. The planned tests check only the exit-2 cases (`report.test.mjs` calls `writeReport()` directly), so this bug passes the tests. — Fix: in step 13, change the guard to skip `report` as well as `status`. Add an `ab-command.test.mjs` case in which `report --round 1 --notes <file>` exits 0 and writes `<root>/report/round-1.html`.
- [Commands / allow rule] The "How to verify" command `node apps/ab-test/ab.mjs status` has no allow rule. — `.claude/settings.json:4-54` has no `node apps/ab-test/*` rule. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:82`) and the fixed rules of `write_run_settings()` (`:543-554`) have none, and `.claude/bootstrap.json:113-160` `stack.extraCommands` has no A/B row with `"run": true`. — The headless run stops as BLOCKED at this command. The command would also read the owner's real `~/.cache/claude-ab-test`. — Fix: remove the command from "How to verify" (the `ab-command.test.mjs` cases already cover `status`). If you want the command, add a rule "(owner, by hand)" in `.claude/settings.json`.

### Non-blocking concerns
- [Breaking changes] The existing test `writeMetrics writes v 1 with every field of the shape` checks the exact key list. — `apps/ab-test/test/metrics.test.mjs:109-110`. Step 1 adds `plan` and `tests`, so this test fails. — Add it to Breaking changes and to the metrics.test.mjs line of Tests (new key order, and `plan`/`tests`/`quality` null by default).
- [Contracts] The cost of side A is not defined. — The plan session gives `cost: null` unless the transcript has `costUSD` lines (step 5), and `claude`/`codex` = run + plan. — A's `claude.cost` is then null (if the sum uses `addNull`) or it is only the run cost under a "run + plan" label. Write the rule down: for example, `claude.cost` = the exact run cost, and `split.plan.claude.cost` is null with the report note "plan cost not measured". Or name a price source.
- [Wiring] `runStats()` needs `logMtimeMs`, and `launchedMs()` is not exported. — `run-stats.mjs:145`, `:197`, `:39`. Step 5 does not say where `logMtimeMs` comes from (statSync of the log) or how `planSession()` gets `launchedMs` (a local parse of `- **Launched**:`, the rule of `LAUNCHED_RE` at line 13). Add both to step 5.
- [Tests / private data] `side-a` through `main()` has no way to get a fake projects folder or a fake Codex folder. — `OPTIONS['side-a'] = ['ticket','slug','repo','dir']` (step 6). `runStats()` defaults to the real `~/.claude/projects` and `~/.codex/sessions` (`run-stats.mjs:36`, `:145`). — The command test would read the owner's real transcripts. Pass `deps.projectsDir` and `deps.codexDir` (like `deps.sampler`), and name them in step 6 and in Harness constraints.
- [Decisions vs code] "The judge copy of a run is made again … so the hand-made copy of #311 is replaced" does not agree with step 10. The default `n` is the highest `b-<k>` with metrics: for #311 that is the new plan run `b-2`, so `judge/b-1` stays as it is. Also, each `judge` call overwrites `quality.review` in A's `runs/a-1/metrics.json`, so A keeps only the review against the last B run that was judged. Key A's review by B run (`review: { 'b-2': … }`), or state that only the plan run is judged.
- [Docs] `docs/ab-test.md:98` says "`quality`: null until plan 3 fills it". Step 16 must replace that line too.
- [Contracts] For `--output-schema`, Codex structured output needs `additionalProperties: false` and a full `required` list on every object, including the items of `diff1`/`diff2`, not only at the top (step 7).
- [Contracts] The stop rule does not define its terms. "Behaviour pass rate" has no denominator: are shape failures in it or not? "The newest B run with a `plan` key" is ambiguous, because after step 1 every new metrics file has the `plan` key, with `null` for no-plan runs. Say "a non-null `plan`".
- [Idempotency] If `side-a` runs again after `judge`, it writes a new `runs/a-1/metrics.json` without `quality`. If `judge` runs again, the "new empty folder `review-b-<n>`" already exists. Keep `quality` on a rewrite, and remove and make again the review folder (only below `<dir>/judge/`).
- [Concurrency] `judge` and `side-a` take no sandbox lock. `judge` reads `runs/b-<n>/tree` and rewrites two metrics files. Take `takeLock(dir, 'judge')` as `runB()` does. Refuse a B run whose status is not `done`.
- [Reference implementation] `/tmp/abcost/*.mjs` is not in the repo, and a run cannot read it (`Read(./**)` only, `.claude/settings.json:5`). Steps 4 and 5 must hold the full logic, and the plan must not count on those files.
- [Template] Steps 4, 5, 8, 9 and 12 each add 4 to 7 functions. They are longer than 2 to 5 minutes. Split them (for example 4a `checkSlotCalls`, 4b `codexTestCalls` + `scopeLines`, 4c `unitFileCount` + `testTime`).
- [Contracts] A's `status` value is not given, but `statusLines()` prints `m.status` (`ab.mjs:81`). Name it (for example `merged`).
- [Edge] `unitFileCount()` hardcodes today's `package.json` globs, and an older merge commit can have other globs. Read `package.json` at `<merge>` with `git show`, and use the fixed regex only as a fallback.
- [Claim] "`apps/dashboard/test/features.test.mjs` scans only `apps/dashboard/`" is close but not exact: it also scans the root `test/` (`features.test.mjs:247-248`). The conclusion (an import from `apps/ab-test/` is not checked) stays true.
- [Not verified] The Codex rollout shape (`event_msg`, `payload.type` `item_completed`, a `CommandExecution` item with `aggregated_output` and `duration`) and the claim that a background Bash tool_result names the output file. No code in the repo parses these shapes (grep for `CommandExecution|aggregated_output` gave no hit), and I did not read real transcripts or rollouts. One redacted sample line of each, kept as a test fixture, would prove them.

### Edge cases the plan should address
- A check-slot call of an A run that went to a test worker (`part i/n sent to worker`, `check-slot.mjs:1368`; the A runs had no `CHECK_SLOT_NO_REMOTE`). The run time is remote and the queue lines differ. Count such calls apart.
- Claude calls `check-slot.mjs wait` long after the run ended, or reads the output file with Read. The "end = the first tool result with `done: exit`" rule then adds that delay to the run time.
- A hidden test that reads a stripped agent config file (`.claude/settings.json`, `.claude/skills/…`). It fails in B's judge copy only because of the strip commit, and is counted as a behaviour failure. Restore the stripped paths from the strip commit's parent in `makeJudgeCopy()`.
- A relaunched or resumed A run (more than one session group, the Launched line rewritten). `runStats()` takes the earlier start, but the plan window ends "before the run's Launched time", which can then be a later relaunch.
- The plan session written in a worktree, in a conductor chat, or with more than one Write of `.plans/<slug>.md` (a rewrite). Say which Write starts the window.
- A B run with an empty diff, or with the status `stopped: time`. What do the judge and the report show?
- `report --round 2` before any round-2 run (every row is `not run`): the stop-rule box must not divide by zero.
- `judge` on a ticket whose `ticket.json` `hidden` is empty: `quality.hidden` should say "0 files", not 0/0 = NaN.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (`codexRunUsage()` and `loadSubagents()` do not give what steps 4 and 5 need)
- [ ] Reference implementation mirrored, deviations justified (`/tmp/abcost/` is not in the repo)
- [ ] Breaking changes for changed symbols listed (consumer search done) (metrics.test.mjs key list is missing)
- [ ] Wiring & registration matches the code (declared, exported, imported, registered) (the `--ticket` guard blocks `report`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no HTTP endpoint)
- [x] Restart after dashboard changes respected (no dashboard file changed, if blocking item 1 is fixed inside apps/ab-test/)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node apps/ab-test/ab.mjs status` has no rule)

```
Update the plan at .plans/20261217-145346-ab-round-1-same-plan.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Stop using codexRunUsage() to find or filter Codex rollouts: it returns no file path, prompt or start time per session. In apps/ab-test/side-a.mjs, add an own rollout finder that mirrors dayFiles()/firstLine() of run-stats.mjs and gives { file, cwd, startMs, prompt }. Use it for the slug filter of the plan session and for the rollouts that testTime() reads. (evidence: apps/dashboard/features/insights/run-stats.mjs:87-133, :124)
2. Do not use loadSubagents() for the window filter: its messages have no timestamps, and it lives below .claude/, which a run cannot edit. Read the subagent transcripts of the plan session in side-a.mjs with the timestamp of each assistant line. Count one entry per message id inside the window. Update the Wiring table. (evidence: .claude/scripts/run-usage.mjs:209-213)
3. Change the test-time rule. A finished check-slot wait prints only the last 40 lines, and a 124 wait prints only "still running", so "in line" and "started after" are often not in any tool result. Give queueSec 0 only when the visible text holds the call's start line with no "in line" before it. Mark every other case unsplit. Add a test-time case with a 40-line tail that gives split false. (evidence: .claude/scripts/check-slot.mjs:1037, :1067, :1070, :1597, :1606)
4. In step 13, change the guard `if (cmd !== 'status' && !ticket)` so that `report` needs no --ticket. Add an ab-command test in which `report --round 1 --notes <file>` exits 0 and writes report/round-1.html. (evidence: apps/ab-test/ab.mjs:100)
5. Remove `node apps/ab-test/ab.mjs status` from How to verify: it has no allow rule for a headless run, and it reads the real harness root. Or add a rule "(owner, by hand)". (evidence: .claude/settings.json:4-54; .claude/scripts/auto-pipeline.sh:82, :543-554)

SHOULD FIX:
1. List the exact-key assertion of metrics.test.mjs in Breaking changes and Tests: the new keys plan and tests break it. (evidence: apps/ab-test/test/metrics.test.mjs:109-110)
2. Define A's cost: the plan session has no exact cost. Say what claude.cost holds and how the report labels it. (evidence: step 5)
3. In step 5, say that runStats() gets logMtimeMs from statSync of the log, and that planSession() gets launchedMs from a local parse of the Launched line. (evidence: run-stats.mjs:39, :145, :197)
4. Pass deps.projectsDir and deps.codexDir to side-a in main(), so the command test never reads the real ~/.claude/projects or ~/.codex/sessions. (evidence: run-stats.mjs:36, :145)
5. Make the #311 judge decision agree with the default n (b-2), and key A's quality.review by the B run, so that a second judge call does not overwrite it. (evidence: steps 9-10, Decisions "The judge copy of a run is made again")
6. In step 16, replace "`quality`: null until plan 3 fills it". (evidence: docs/ab-test.md:98)
7. In review-schema.json, put additionalProperties false and a full required list on every object, also on the items of diff1/diff2. (evidence: step 7)
8. Define the denominator of the behaviour pass rate. Write "a non-null plan" in place of "a plan key". (evidence: Decisions stop rule, step 12)
9. Make side-a and judge idempotent: keep quality on a side-a rewrite, and remove and make again review-b-<n>. Take the sandbox lock in judge, and refuse a B run whose status is not done.
10. Put the full logic of /tmp/abcost into steps 4-5: a run cannot read /tmp. (evidence: .claude/settings.json:5)
11. Split steps 4, 5, 8, 9 and 12 into steps of 2 to 5 minutes.
12. Name A's status value for statusLines(). (evidence: apps/ab-test/ab.mjs:81)
13. Read the npm test globs from package.json at <merge>, with the fixed regex only as a fallback.

ADD THESE EDGE CASES:
- An A check-slot call that went to a test worker ("sent to worker"): count it apart.
- A wait called long after the run ended, or the output file read with Read: the end time must not include the delay.
- A hidden test that reads a stripped agent config file: restore the stripped paths in the judge copy.
- A relaunched or resumed A run: say which Launched time ends the plan window.
- A plan session in a worktree or conductor chat, or with more than one Write of the plan file.
- A B run with an empty diff, or with the status stopped: time.
- report --round 2 with every row "not run": no division by zero in the stop rule.
- A ticket with no hidden test file: quality.hidden says 0 files, not NaN.

Do not change anything the validation did not flag.
```
