**Validation round:** 2

## Plan validation: 20261206-153317-check-slots.md

**Verdict:** APPROVE WITH CHANGES

Most of the round-1 fixes are correct and checked against the repo: the slot create (temp file + `linkSync`), the `reclaim.lock` protocol, the process-group wait with `pgid` in the slot file, `/bin/sh -c`, filtered runs that skip the slot, and the self-test env clearing. Two fixes are not complete. One skill text still runs an unfiltered "Test (full)" in the foreground, and the new heartbeat test cannot fail.

### Blocking issues

- [Edge cases / incomplete round-1 fix X7] The background sentences miss two callers that run an unfiltered "Test (full)" in the foreground. Evidence: `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:72` (2a item 1: "If that row is "not available yet", run "Test (full)" once and treat it as the scoped run"), also run again by 2c item 4 (`:104`). The second caller is `templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:51` ("Run `command` exactly as given"), which runs the test reviewer's "Test (full)" fallback. Step 9 says "Step 2's scoped end-to-end run use a file filter … (no change)", but that is not true for 2a item 1. Step 9 also changes only `test-reviewer.md`, which is the agent that writes the command, not the skill that runs it. Why it breaks: in a repo with no "Test (one file)" row, the wrapper waits for a slot inside a foreground Bash call and hits the 10-minute limit. Fix: add the background sentence to `skill-3-test` 2a item 1 (and through it 2c item 4), and to `test-review/SKILL.md` Step 3 item 4 for a command with no filter. Add `test-review/SKILL.md` to Affected files and to the **skill text** test.
- [Tests: a test that cannot fail] The "Heartbeat" case does not fail without the heartbeat. The stale rule in **Contracts** is "(owner dead OR file older than 30 s) AND (`pgid` null OR group gone)". In this case the owner is alive and the fake's group runs, so the slot is never stale, with or without the touch. Evidence: plan lines 67 (stale rule) and 175 (the case). The claim "no heartbeat (the second caller starts early)" in line 188 is false. The heartbeat only matters while the owner is alive and the named group is gone or null, for example when shard 1 ended but shards 2..n still run. Fix: assert that the slot file's mtime is less than 300 ms old after 1.5 s of a 2 s run (`CHECK_SLOT_HEARTBEAT_MS=100`). Or test a state where only the heartbeat keeps the slot: shards with shard 1 fast and shard 2 slow, `CHECK_SLOT_STALE_MS=600`, and a second caller that must keep waiting.

### Non-blocking concerns

- [Contracts / shards] Step 3 says "call `setGroup(file, child.pid)` after each spawn". Each call replaces the `pgid`, so the slot file names the **last** shard's group, not "the first shard's group" as the same sentence says. When the wrapper gets `SIGKILL`, only one group protects the slot, and the slot frees while the other shards still run. Suggestion: store `pgids: [..]` in the slot file. Stale then means every listed group is gone. Write the list once, after all spawns.
- [Race] The reclaim lock is broken with a stat, then a rename. Between the two, the old holder can remove the folder and a new caller can make a fresh one. The rename then takes the fresh lock, and two reclaimers run, which is the double-delete race that the lock is meant to stop. The loser's `renameSync` also throws `ENOENT`, and the plan does not say what happens then. Suggestion: after the rename, check that the renamed folder's mtime is still older than 10 s; if it is not, rename it back with `EEXIST`-safe handling, or skip. In any case, ignore `ENOENT` of the rename and say so in Step 2.
- [Tests: strength] Line 188 says "Each case fails without the feature" for the concurrent cases. Without the temp file + `linkSync`, an empty `wx` file is already "bad JSON + fresh → not stale", so "Concurrent" probably passes. "Concurrent reclaim" catches the double delete only by chance. Suggestion: say that these two cases are probabilistic. Add a deterministic `reclaim()` unit case: a fresh file that replaces the stale one between the first read and the in-lock re-read stays.
- [Tests: harness] Each wrapper in the concurrent cases ("Concurrent", "Concurrent reclaim", "Killed wrapper") must be its own process: an in-process `main()` shares `process.pid`, so the `.tmp-<pid>-<k>` names collide and `release()` cannot tell two in-process owners apart. Suggestion: say "spawned with `process.execPath check-slot.mjs`" for these cases.
- [Signatures] `reclaim(dir)` and `tryAcquire(dir, slots)` take no stale time. `main(argv, env, cwd)` takes `env` as a parameter, so an in-process test that sets `CHECK_SLOT_STALE_MS` in `env` has no effect when these functions read `process.env`. Suggestion: pass an `opts` object (`staleMs`, `heartbeatMs`) through.
- [Wiring] The exported names in the Wiring table (line 118) leave out `commandProblem`, which Step 1 exports and the self-test tests.
- [Self-test env] Step 4 clears five variables. `CHECK_SLOT_CORES`, `CHECK_SLOT_HEARTBEAT_MS` and `CHECK_SLOT_STALE_MS` stay inherited in a case that does not set them. Suggestion: delete every `CHECK_SLOT*` key, then set the values of the case.
- [Reference implementation] `scripts/test-cost.mjs` does not exist on `main` (#56 is not merged, and this plan does not wait for it). An existing process-group pattern on `main` is `skills/bootstrap-project/scripts/upgrade-run.mjs:676-678` (`detached: true`, `process.kill(-child.pid, 'SIGKILL')`). Name it as the reference.
- [Owner decision / scope] The parent records the owner decision "1A — the test-suite plan goes before the check-slot plan" (`.plans/20261206-114057-parallel-runs-parent.md:23`). This plan's only `Waits for` is #55, so it can start before plan 1 (#56) merges. The plan does not mention 1A. `parseWaitsFor()` takes more than one `Waits for` line (`apps/dashboard/watch.mjs:17-29`, it collects a list). Suggestion: add a Context line that says how 1A is kept. Either add `- **Waits for**: claude-config plan 20261206-114058-tick-on-demand merged`, or explain why 1A does not need it (memory rule: Waits-for only for real code dependencies).
- [Slot bypass] Any extra argument skips the slot, for example `check-slot.mjs full --coverage` or `-- --silent`. A full suite then runs with all cores and no slot. Suggestion: the AGENTS.md sentence of Step 8 and the skill-3-test text should say "add only a file or test-name filter; any other flag goes into `stack.commands.test`".
- [Edge] `CI` "is set" also matches `CI=false` and `CI=0`, which some tools export. Suggestion: treat `''`, `0` and `false` as unset.
- [Edge] Step 3 does not give the exit code and message for a pool folder that cannot be made or written (`EACCES`, a read-only home), or for a `cwd` outside a git repo (`git rev-parse` fails). Suggestion: exit 2 with `[check-slot] <reason>`, plus a self-test case.
- [Edge] A wrapper that gets `SIGKILL` between `writeFileSync(tmp)` and the delete leaves a `.tmp-<pid>-<k>` file in the pool forever. Suggestion: `reclaim()` deletes a `.tmp-*` file whose PID is dead.
- [Edge] The heartbeat runs `utimesSync` on the file with no owner check. After a foreign file replaces the slot file (the "Release keeps a foreign file" case), the heartbeat keeps that file fresh. Suggestion: touch only when the file still names this PID, or accept this and say so.
- [Edge] The child is `detached`, so it is in a background process group when a person runs the row at a terminal. A runner that sets raw mode on the TTY gets `SIGTTOU` and stops, and the wrapper then waits forever. Suggestion: name it in Harness constraints, or use `stdio: ['ignore', 'inherit', 'inherit']` so the child gets no TTY stdin.
- [Edge] With 10 runs and 2 slots, the slot wait plus the suite can pass the 2-hour background `timeout`. The killed wrapper then looks like a failed suite. Suggestion: in `skill-3-test` Step 3, a timeout before any `[check-slot] slot <k> of` line is an environment failure: start the command again once, with no fix round.
- [Consumers] A plan's **How to verify** can still list the raw command, for example `pnpm test`, taken from the row's note. Phase 3 then runs it with no slot, and the `allowCmds` rule `Bash(pnpm test*)` still allows it. Suggestion: one line in the AGENTS.md.tmpl paragraph: "A plan names the row command, not the command in the note."

### Edge cases the plan should address

- A `cwd` outside a git repo, or a pool folder that cannot be written. Today the exit code and message are not defined.
- `CI=false` or `CI=0` in the environment. Today the slot is skipped silently.
- Shards when the wrapper gets `SIGKILL`: the later shard groups are not in the slot file.
- A timeout during the slot wait versus a timeout during the suite.
- Extra flags that are not filters skip the slot.
- `.tmp-*` files left in the pool.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Checked: `render.mjs:167`, `:459`, `:573-590`, `:593`, `:600-620`, `:643-645`, `keepConfig()` at `:1230`; `auto-pipeline.sh:402-419`, `:442-463`; the step 9 anchors in skill-2-implement (`:36`, `:68`), skill-3-test (`:158`, `:171`), skill-auto-pipeline (`:136`, `:233`), skill-5-ship (`:132`), skill-6-finish (`:68`), pr-feedback (`:111`), test-reviewer (`:48`); AGENTS.md.tmpl `:120`; checklist.md `:21`, `:75`; lessons last = 33 (#55 adds 34); "19 lines in 8 files" is correct; the grep of `| Test (` in the bootstrap test prints nothing.
- [ ] Reference implementation mirrored, deviations justified (`test-cost.mjs` is not on `main`)
- [x] Breaking changes for changed symbols listed (consumer search done; the only other consumer is `contracts-jump.mjs:190`, a prompt text)
- [x] Wiring & registration matches the code (small gap: `commandProblem` is not in the export list)
- [ ] Scope stays inside the goal; no open decision is taken silently (owner decision 1A is not mentioned)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (N/A: no endpoint)
- [x] Restart after dashboard changes respected (not touched)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the heartbeat case cannot fail)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261206-153317-check-slots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add the background sentence to skill-3-test Step 2a item 1 (the "Test (full)" fallback, which 2c item 4 also runs again) and to test-review/SKILL.md Step 3 item 4 (it runs the reviewer's command; a "Test (full)" with no filter starts in the background). Add test-review/SKILL.md to Affected files and to the skill text test. Remove the claim that Step 2 needs no change. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:72, :104; skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:51)
2. Replace the Heartbeat test with one that fails without the heartbeat. For example: during a 2 s run with CHECK_SLOT_HEARTBEAT_MS=100, the slot file mtime is less than 300 ms old after 1.5 s. Or: shards, shard 1 fast and shard 2 slow, CHECK_SLOT_STALE_MS=600, and a second caller keeps waiting. Fix the "no heartbeat" claim in the "Each case fails" line. (evidence: plan lines 67, 175, 188)

SHOULD FIX:
1. Store all shard groups in the slot file (pgids list, written once after all spawns); stale = every group gone. Remove the "names the first shard's group" contradiction. (evidence: plan Step 3)
2. Reclaim lock break: ignore ENOENT of the losing rename, and after a rename check that the renamed folder is still older than 10 s. (evidence: plan Contracts "Reclaim lock", Step 2)
3. Say that the two concurrent cases are probabilistic, and add a deterministic reclaim() case: a fresh file that replaces the stale one before the in-lock re-read stays. (evidence: plan lines 177-178, 188)
4. Say that the concurrent, killed-wrapper and signal cases spawn each wrapper as its own process. (evidence: plan Tests)
5. Pass staleMs and heartbeatMs from main's env into reclaim(), tryAcquire() and the heartbeat. (evidence: plan Step 2 signatures)
6. Add commandProblem to the export list of the Wiring table. (evidence: plan line 118)
7. In the self-test, delete every CHECK_SLOT* key from the env, not only five. (evidence: plan Step 4)
8. Name skills/bootstrap-project/scripts/upgrade-run.mjs:676-678 as the process-group reference that exists on main; test-cost.mjs is not merged. (evidence: plan Reference implementation)
9. Say how owner decision 1A (test-suite plan before check-slot plan) is kept: a second Waits-for line for 20261206-114058-tick-on-demand, or the reason it is not needed. (evidence: .plans/20261206-114057-parallel-runs-parent.md:23; apps/dashboard/watch.mjs:17-29)
10. In the AGENTS.md.tmpl sentence: add only a file or test-name filter to the row; other flags go into stack.commands; a plan names the row command, not the command in the note. (evidence: plan Step 8)
11. Treat CI values '', '0' and 'false' as unset. (evidence: plan Step 3)
12. Define the exit code and message (2) for a cwd outside git and for a pool folder that cannot be written, with a self-test case. (evidence: plan Step 3)

ADD THESE EDGE CASES:
- .tmp-<pid>-<k> files of a killed wrapper are deleted by reclaim() when their PID is dead.
- The heartbeat touches the slot file only while it names this PID.
- A detached child at a terminal: the child gets no TTY stdin (stdio ['ignore','inherit','inherit']), or a note in Harness constraints.
- A 2-hour timeout before the "[check-slot] slot <k> of" line is an environment failure: start again once, with no fix round.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
