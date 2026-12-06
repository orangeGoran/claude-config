**Validation round:** 1

## Plan validation: 20261206-153317-check-slots.md

**Verdict:** APPROVE WITH CHANGES

The plan matches the repo closely. `render.mjs` `checkParams()`, `buildVars()` (`commandRows`, `usageRows`, `commandsMd`, `allowCmds`, `allow`, `runExtra`), `SUITE_MARK_RULE`, the `auto-pipeline.sh` preflight functions and the test helpers all exist as the plan describes them. Three gaps would give broken behaviour: the child runs without a shell, the self-test inherits the slot env, and short filtered calls now wait for a slot while they run in the foreground.

### Blocking issues

- [Breaking changes / Edge cases] **The child runs with no shell, but `checkParams()` does not refuse every shell feature, so "the split is exact" is wrong.** Evidence: `render.mjs:167` refuses only `; & | < > \` $ " ' \ CR LF`. It accepts globs (`*`, `?`, `[`), `~` and a leading `VAR=value` word. Today the Bash tool runs the row in a shell, so `node --test test/*.test.mjs` (Node 20 has no glob support in `--test`), `NODE_OPTIONS=--max-old-space-size=4096 pnpm jest` and `~/bin/x` all work. After the upgrade, `spawn(words[0], …)` gives exit 127 or runs the wrong files, and the test gate fails in that repo. The reference `upgrade-run.mjs:715` can split commands with no shell because there a command that cannot start is only "could not start" (`contracts.md:171`). The test rows have no such soft path. Fix: run the command through `/bin/sh` with the extra args as positional parameters, for example `spawn('/bin/sh', ['-c', filled + ' "$@"', 'sh', ...extra], …)`. This is safe because `checkParams()` already refuses `$`, quotes and operators, so only today's glob, tilde and assignment behaviour stays. The other option: refuse these shapes in `checkParams()` for `test` and `testE2e` and list that as a breaking change. In both cases, add a self-test case (a `test` command with a glob and with `FOO=1` prefix).
- [Tests / Edge cases] **The self-test fails when it runs inside a slot or in CI.** Evidence: the plan's own Open point (step 16) upgrades this repo, so its "Test (full)" (`.claude/bootstrap.json:95` `npm test`) runs through `check-slot.mjs full`. The child gets `CHECK_SLOT_HELD=1`. `test/bootstrap-project.test.mjs:2033-2035` (the pattern the new core test mirrors) passes `{ ...process.env }` minus only `NODE_TEST_CONTEXT` to the rendered self-test. When the self-test cases build their env from `process.env` (or `main()` uses its default `env = process.env`), the "Wait", "Fair share", "Stale" and "Signal" cases take the held shortcut, or the `CI` shortcut on a CI machine, and fail. Fix: say in step 4 and in the Tests section that every self-test case builds its env with `CHECK_SLOT_HELD`, `CHECK_SLOT_WORKERS`, `CHECK_SLOTS` and `CI` removed (and `CHECK_SLOT_DIR` and `CHECK_SLOT_CORES` set), and that the bootstrap test deletes the same keys. Add one case that runs the "Wait" scenario with `CHECK_SLOT_HELD=1` and `CI=1` in the outer `process.env`.
- [Scope / Breaking changes] **Filtered and fallback calls run in the foreground and now wait for a slot, but the plan says no skill text changes.** Evidence: only `skill-3-test/SKILL.md:158` says to start a full command in the background with a 2-hour limit (`grep -c run_in_background` over the templates finds it only in skill-3-test). The calls that run "Test (end to end)" with a filter, or "Test (full)" as a fallback, have no background rule. They are `skill-3-test/SKILL.md:80` (scoped e2e loop), `skill-4-verify/SKILL.md:58` and `:93`, `test-reviewer.md:48` (must-fail commands), `pr-feedback/SKILL.md:111`, `skill-6-finish/SKILL.md:68` and `skill-auto-pipeline/SKILL.md:233`. A one-file e2e run that took 20 s can now wait for a whole suite of another worktree (6 minutes in the plan's own example, longer with 10 runs). That hits the Bash tool's foreground limit of 10 minutes at most. The wrapper then gets killed and the model retries or reports a failure. Fix: take one rule and write it in Decisions and Contracts. Option (a), recommended: a call with extra arguments does not wait for a slot. It runs at once with `fairShare(cores, held)`, which matches the plan's own reason "a filtered run is small". Option (b): add the background rule (`run_in_background`, 2-hour limit) to each listed skill text, and add render tests for each one.

### Non-blocking concerns

- [Tests] **No test proves the heartbeat.** A broken heartbeat passes every listed case, but in real use each suite longer than 30 s loses its slot to the stale check, and the limit is gone. Suggestion: add test hooks (`CHECK_SLOT_STALE_MS`, `CHECK_SLOT_BEAT_MS`), or export `heartbeat()`, and assert that the file time moves forward while the fake runs. Also test that `release()` keeps a file that holds another PID (a stolen slot).
- [Edge cases] **Stale-delete race.** Two waiters can both see `slot-1.lock` as stale. A deletes it and creates a new file with `wx`. Then B's late `unlinkSync` deletes A's fresh file, and B also takes slot 1. Two suites then hold "one" slot. Suggestion: before the delete, read the file again and compare PID and file time, or rename it to `slot-1.lock.stale-<pid>` first (only one rename wins). Say in the plan that solver-web's code has the same window, if it does.
- [Edge cases] **`process.kill(pid, 0)` throws `EPERM` for a live process of another user.** `isAlive` must treat `EPERM` as alive and only `ESRCH` as dead.
- [Edge cases] **The heartbeat on a deleted file.** After a Mac sleep longer than 30 s, another caller can delete this caller's file as stale. Then `utimesSync` throws `ENOENT` in the timer. The plan must catch it (keep running, log once), or the wrapper crashes in the middle of a suite.
- [Edge cases] **Self-call recursion.** When an adopt or upgrade copies the rendered row into `stack.commands.test` (`node .claude/scripts/check-slot.mjs full`), the child calls itself again and again: `CHECK_SLOT_HELD=1` makes each nested call run at once, with no limit. Suggestion: `suiteCommand()` and `checkParams()` refuse a command that names `check-slot.mjs`.
- [Edge cases] **Other marks.** `contracts.md:107` allows `<file>` in every command. A `testE2e` such as `pnpm test:e2e <file>` would keep a literal `<file>`, because `fillMarks` replaces only the three new marks. A `<workers>` in `testScoped`, `lint` or other commands stays literal in their rows. Suggestion: `checkParams()` refuses `<workers>`, `<shard>` and `<shards>` outside `test` and `testE2e`. The script exits 2 when a mark other than these three is left after `fillMarks`, or it replaces `<file>` with the extra arguments.
- [Edge cases] **Signals while the script waits, and shards with `CI` or `CHECK_SLOT_HELD`.** Step 3 does not say whether the signal handlers are on during `acquire()`, or whether the held and `CI` shortcuts still use shards. The handlers must be removed in `finally`: the self-test calls `main()` in the same process many times, and a left-over handler catches the test runner's own `SIGTERM`.
- [Edge cases] **A `SIGKILL` of the wrapper alone** (not of its group) leaves the suite children running, while their slot is free (dead PID). Suggestion: say in the plan that the children stay in the wrapper's process group (no `detached`), so a group kill stops them, and name this limit in contracts.md.
- [Edge cases] **Shard output buffers** can reach 16 × 64 MiB = 1 GiB in the wrapper. The parent's reason for this plan is memory (9 of 10 GB swap). Suggestion: write each shard's output to a temp file and print it after the shard ends, or set a lower limit.
- [Edge cases] **Mixed `CHECK_SLOTS` values.** A dashboard run with `CHECK_SLOTS=3` and a terminal run with the default 2 see different pools: the 2-slot caller ignores `slot-3.lock`. Name this in contracts.md: all callers on one machine must use one value.
- [Scope / Docs] **The "Parallel runs" line in `docs/roadmap.md` does not exist yet.** `grep -n -i "parallel" docs/roadmap.md` prints nothing. Plan 1 (#56, `20261206-114058-tick-on-demand.md` step 16) adds that line, but this plan waits only for #55. Step 14 must say what to do when the line is missing: add the line as plan 1 specifies, or stop with BLOCKED as `20261206-151431-server-tests-on-ticks.md:81` does.
- [Owner decisions] The parent lists "commands baked in at render (recommended)" (`parallel-runs-parent.md:42`). This plan takes the other option (read at run time) and gives a reason, under "Decisions taken for the owner". That is allowed by the convention, but step 14 must record it in the parent as this plan's choice, not as the parent's recommendation.
- [Estimates vs measurements] "11 places name these rows" is wrong. The plan's own command `grep -rn -E "Test \(full\)|Test \(end to end\)" skills/bootstrap-project/templates` prints 19 lines on main today, in 8 files. Give the real count, or "the lines that this grep prints".
- [Public repo] The plan says that solver-web is named only as "a project with its own 2-slot wrapper". But it names solver-web about 10 times, and step 16 puts it in the PR body. The parent plan already names it, so this is not new data, but make the plan agree with its own Hard-rules line.
- [Wiring] Step 13 says "the two core-script lists". `test/bootstrap-project.test.mjs:2529-2531` has one list in the explicit-imports test. Name the one list.
- [Upgrade path] In a merge upgrade, a model can treat the old raw "Test (full)" row as a project fact and keep it (`SKILL.md:46`: "(b) is only project facts (commands …)"). Then the repo never gets the slot. Suggestion: the checklist line of step 11 also says that the "Test (full)" and "Test (end to end)" rows are standard rows in the wrapper form.
- [Context] `.plans/20261206-114057-parallel-runs-parent.md` has changes that are not committed (git status `M`). The run worktree starts from `origin/main`, so step 14 needs the parent's Plans item 4 and the two "Plan 4" Open decisions to be pushed first.

### Edge cases the plan should address

- A command with a glob, `~` or `VAR=value` prefix — it works today in the Bash tool and gives 127 or wrong files with no shell.
- A self-test inside a slot or in CI — the inherited `CHECK_SLOT_HELD` or `CI` makes the slot cases pass at once.
- A one-file e2e call in the foreground while both slots are held — the 10-minute Bash limit kills the wait.
- Two waiters that clear the same stale file — both hold slot 1.
- `EPERM` from `process.kill(pid, 0)` — a live slot of another user is cleared as dead.
- A heartbeat on a file another caller deleted — `ENOENT` in the timer.
- `stack.commands.test` that runs `check-slot.mjs` — the calls nest with no end.
- `<file>` in `testE2e`, or `<workers>` in a command other than `test` and `testE2e`.
- `SIGTERM` while the script waits, and signal handlers that are left on after `main()` returns.
- A `SIGKILL` of the wrapper only — the children run on without a slot.
- `git rev-parse` fails (not a git folder) — give its exit code and message.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the roadmap "Parallel runs" line, which plan 1 adds, and the "11 places" count)
- [ ] Reference implementation mirrored, deviations justified (the no-shell deviation is justified with a wrong premise)
- [ ] Breaking changes for changed symbols listed (consumer search done; the glob, env-prefix and foreground-wait consumers are missing)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (solver-web is named, against the plan's own line)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (no heartbeat test; the self-test env is not isolated)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261206-153317-check-slots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Run the suite command through /bin/sh with the extra arguments as positional parameters (spawn('/bin/sh', ['-c', filled + ' "$@"', 'sh', ...extra])), or make checkParams() refuse globs, "~" and a leading VAR=value word for test and testE2e and list that as a breaking change. Correct the deviation reason "the split is exact", and add self-test cases with a glob and an env prefix. (evidence: skills/bootstrap-project/scripts/render.mjs:167 accepts * ? [ ~ =; upgrade-run.mjs:715 can use a plain split only because "could not start" is not a failure there, contracts.md:171)
2. Make every check-slot.selftest.mjs case build its env with CHECK_SLOT_HELD, CHECK_SLOT_WORKERS, CHECK_SLOTS and CI removed, and make the bootstrap test delete the same keys. Add a case that runs the Wait scenario with CHECK_SLOT_HELD=1 and CI=1 in the outer env. (evidence: test/bootstrap-project.test.mjs:2033-2035 passes process.env minus only NODE_TEST_CONTEXT; .claude/bootstrap.json:95 means npm test runs inside a slot after the step-16 upgrade)
3. Decide how filtered calls and foreground calls deal with the slot wait. Recommended: a call with extra arguments does not wait; it runs at once with fairShare(cores, held). Otherwise add the background rule (run_in_background, 2-hour limit) to each skill text that runs these rows, with render tests. Write the choice into Decisions, Contracts and Breaking changes. (evidence: only skill-3-test/SKILL.md:158 has the background rule; skill-3-test:80, skill-4-verify:58 and :93, test-reviewer.md:48, pr-feedback:111, skill-6-finish:68 and skill-auto-pipeline:233 run in the foreground)

SHOULD FIX:
1. Add a heartbeat test (stale and beat test hooks, or an exported heartbeat()) and a test that release() keeps a file that holds another PID.
2. Close the stale-delete race: read the file again before the delete, or rename it first so that one caller wins.
3. Treat EPERM from process.kill(pid, 0) as alive; catch ENOENT in the heartbeat timer.
4. Refuse a test or testE2e command that names check-slot.mjs (suiteCommand and checkParams).
5. Refuse <workers>, <shard> and <shards> outside test and testE2e; define what happens with <file> in testE2e.
6. Say whether the signal handlers are on during acquire(), remove them in finally, and say whether the CI and held shortcuts use shards.
7. Lower the shard output memory (temp files, or a lower limit than 16 x 64 MiB).
8. Step 14: say what to do when docs/roadmap.md has no "Parallel runs" line (plan 1, #56, adds it); record the run-time choice in the parent as this plan's choice, not as the parent's recommendation. (evidence: grep -i parallel docs/roadmap.md prints nothing; parallel-runs-parent.md:42)
9. Replace "11 places" with the real count (19 lines in 8 files) or with "the lines this grep prints".
10. Name solver-web as "a project with its own 2-slot wrapper", as the Hard rules line says, also in the step-16 PR body text.
11. Step 13: "the list" (one list) of the explicit-imports test (test/bootstrap-project.test.mjs:2529-2531).
12. Step 11: say that the "Test (full)" and "Test (end to end)" rows are standard rows in the wrapper form, so a merge upgrade does not keep the old raw row.
13. State in contracts.md that all callers on one machine must use the same CHECK_SLOTS value, and that the children stay in the wrapper's process group.

ADD THESE EDGE CASES:
- A command with a glob, "~" or a VAR=value prefix
- A self-test that runs inside a slot or in CI
- A one-file e2e call in the foreground while both slots are held
- Two waiters that clear the same stale slot file
- EPERM from process.kill(pid, 0); ENOENT in the heartbeat
- A test command that runs check-slot.mjs (recursion)
- <file> in testE2e; <workers> in other commands
- SIGTERM while the script waits; handlers left on after main() returns
- SIGKILL of the wrapper alone (orphaned children, slot free)
- Not a git folder (git rev-parse fails)

Do not change anything the validation did not flag.
```
