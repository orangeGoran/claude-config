**Validation round:** 4

## Plan validation: 20261211-202116-test-line.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round 3 edits hold up. The `reclaimLocked` split, the pool-error rule, `FAKE_ID`, `holdTicket` and the `splitArgs` order all match the code. One blocking gap is left in the tests. The test hooks `afterSeq` and `beforeGiveBack` are functions, so they cannot reach a wrapper that the self-test starts as a separate process. Also, `afterSeq` runs before the tickets exist, but the pool-error test needs a point after them. Four places in the skill texts are still missing from Step 9.

### Blocking issues

- [Tests / spec gap] Three tests rely on function hooks inside a separate wrapper process, and one uses the wrong hook point. — Plan:153 ("the `afterSeq` hook makes the pool folder read-only after the tickets are written"), :157 (crash after the counter, "the wrapper"), :159 (`beforeGiveBack` "after the wrapper exits"). Step 3 (plan:123) puts `afterSeq` in `enqueue` between `line.seq` and the tickets. The self-test starts wrappers with `spawn`/`spawnSync` (`check-slot.selftest.mjs:80`, `:83-90`). `main(argv, env, cwd)` (`check-slot.mjs:492`) takes no hooks. The model hook `beforeSlot` reaches only an in-process `reclaim()` call (`check-slot.selftest.mjs:275`). — Why it breaks: (a) A function cannot be passed to a spawned process, so the implementer must invent the path. (b) Read literally, the read-only folder at `afterSeq` makes the ticket writes fail. `enqueue` then deletes its tickets and throws: that is a pool error *before* the tickets, so the run takes "no line" and runs outside the line (plan:124). The test would then prove the opposite of its goal. — Fix: say how each case gets its hook, for example: (1) crash after the counter: call the exported `enqueue(dir, parts, { afterSeq: () => { throw … } })` in-process, assert that no ticket is left, then run a wrapper and check that its number is above the gap; (2) pool error after the tickets: no hook; hold the budget with `holdTicket`, launch the wrapper, wait for its `in line:` line, `chmod` the pool to 0555 (back to 0755 within the time for case 1, and in `finally`), assert that the fake suite never started and that it exits 2 with `cannot run: pool` under `CHECK_SLOT_POOL_ERROR_MS=500`; (3) give-back race: give `main()` a 4th parameter `hooks = {}` that is passed to `enqueue` and the give-back, and run this case through `main(['one', …], env, r.repo, { beforeGiveBack })` in-process. Alternatively, export the give-back function and test it directly.

### Non-blocking concerns (should fix)

- [Step 9 / Affected files] Two places that run "Test (one file)" are missing from the explicit list in Step 9. — `templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md:35` ("**Test gate.** Run "Test (one file)" …") is not in Affected files at all. `templates/core/dot-claude/skills/skill-5-ship/SKILL.md:154` ("Test (one file)" for each file that both sides changed) is not listed; also, `:137` says the background rule only "For "Test (full)" and an unfiltered "Test (end to end)"". The plan's Breaking changes (plan:113) names both files as consumers. — Add `phase-document-commit.md` to Affected files, and add both places to the Step 9 list. Make the `skill-5-ship:137` sentence cover "Test (one file)" too. Update the `SLOT_WAIT` count of `skill-5-ship` (and of `skill-auto-pipeline`, if the sentence goes there) in Step 11.
- [Step 9 / Breaking changes] The Codex test-review skill is not handled. — `templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:13` says: "A check whose command is the "Test (full)" row (it runs `check-slot.mjs`, which writes outside the worktree) → `INVALID (sandbox: check slot)`". After this plan, "Test (one file)" also runs `check-slot.mjs`. The reason in brackets then fits every revert check, so Codex can mark all of them INVALID. In the sandbox, the write to the pool fails before the tickets, so the run takes "no line (pool: …)" and runs anyway. The Step 9 grep lists this line, but the step gives no instruction for it. The Step 11/Tests assertion "no rendered skill … has "check slot"" (plan:175) would conflict with `test/bootstrap-project.test.mjs:689`, which asserts the text `INVALID (sandbox: check slot)` in the rendered `.codex/skills/test-review/SKILL.md`. — Add the file to Affected files. Reword the reason so that it names only the full row: for example, "(a full suite in the test line is too slow for the sandbox)". Either keep the code `INVALID (sandbox: check slot)` and exclude `.codex/` from the "no check slot" assertion, or rename the code and add `test/bootstrap-project.test.mjs:689` to Affected files and Breaking changes. Also say that in the Codex sandbox a "Test (one file)" run is a "no line (pool: …)" run.
- [Spec gap] `withLineLock` is not marked as synchronous or asynchronous. — Plan:123 gives `reclaim()` as `withLineLock(…, { waitMs: 0 })`. The self-test uses the return value of `reclaim()` synchronously (`check-slot.selftest.mjs:193, 208, 225-230, 275-277, 291`: `assert.equal(reclaim(...), 1)`). An async `withLineLock` breaks those cases. A synchronous lock that retries every 50 ms for up to 10 s blocks the event loop: signals (`check-slot.mjs:506-512`) and the heartbeat timer wait up to 10 s, so plan:39 "the waiting tickets … are given back at once" does not hold during the wait. — State one design. For example: `withLineLock` is synchronous; one attempt is sync; `waitTurn` does the 50 ms retries with `await sleep(50)` between sync attempts, up to 10 s, so that signals and the heartbeat still run. The exported `reclaim()` stays sync with one attempt.
- [Tests] The line-order test (plan:149) needs a fixed order of joins. "Three wrappers start one after the other" does not make the ticket numbers A < B < C unless each launch waits until the earlier wrapper is in the line. — Add: "launch the next wrapper only after the earlier one printed its `in line:` line".
- [Step 5 / Tests] The case "Old slot files" (plan:155) needs a live `slot-1.lock`, but Step 5 replaces `hold()` with `holdTicket()`. — Keep `hold()` (or a `holdSlot()` helper) for the old-slot case and for the reclaim cases that delete stale `slot-*.lock` (`check-slot.selftest.mjs:199-230`).

### Nits

- [Step 11] Plan:132 says "count them with `grep -c` on the rendered skills". The test counts matches, not lines (`bootstrap-project-check-slots.test.mjs:88`, `.split(SLOT_WAIT).length - 1`), and the rendered skills exist only in a temp repo. — Say: count the matches of the new text in the edited templates (`grep -o`) and write those numbers into `want`.
- [Step 11] `bootstrap-project-check-slots.test.mjs:81` asserts `[check-slot] all <n> check slots are in use`. Step 8 removes that text. Name this assertion in Step 11 (it becomes `[check-slot] in line: <a> tickets ahead`).
- [Performance] Plan:36 and plan:123 call `sameProcess()` (one `ps` call) for each waiting ticket at every check, under the lock. Twelve parts of one run share one PID, and several wrappers poll each second. — Ask `sameProcess()` once per distinct PID per check, and skip the caller's own PID.
- [Fixture] The fake suite reads its shard only from `--shard=` (`check-slot.selftest.mjs:36`), so the parts of a `one` run all log shard `1` and write the same `fake-1.pid`. The `one` 25-path test (plan:162) checks the `args:` lines, so this is fine. Say so, or let `FAKE_ID` carry the part.
- [Scope of filters] The "retried alone" retry in `skill-3-test:172` can use a filtered "Test (end to end)", which now also waits in the line. The background sentence of Step 9 should name that row there too.

### Edge cases the plan should address

- Read-only pool or sandbox (Codex): `mkdir reclaim.lock` fails with `EPERM`/`EACCES`, not `EEXIST`. `withLineLock` must treat this as a pool error, not as a busy lock that it tries again for 10 s. Today's `reclaim()` does this (`check-slot.mjs:291-292`). Say it for `withLineLock`.
- A folder path in `one` (for example `test/`) counts as 1 path, so need = 1 for a folder with many files. This is acceptable, but contracts.md should say so.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (`reclaim`/`beforeSlot` :287, `breakReclaimLock` :266, `sameProcess` :159, `SLOT_MARKS`/`SLOT_KEYS` render.mjs:191-192, `slotSuite` :681, `CHECK_SLOT_RULE` :534/:753, contracts.md:88/:204/:245, checklist.md:22/:79, AGENTS.md.tmpl:101, auto-pipeline.sh:483)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `test/bootstrap-project.test.mjs:689` and the dot-codex test-review skill are missing
- [x] Wiring & registration matches the code (CHECK_SLOT_RULE already in allow and runExtra)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no HTTP API)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected: the hook-based cases cannot be built as written (blocking issue)
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` settings.json:41, `Bash(node .claude/scripts/changelog-validate.mjs*)` :49, `Bash(node .claude/scripts/check-slot.mjs *)` :38; no deny rule matches)

```
Update the plan at .plans/20261211-202116-test-line.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Say how each hook test reaches the code. Today afterSeq/beforeGiveBack are functions, but the self-test starts wrappers as separate processes (check-slot.selftest.mjs:80-90), and main(argv, env, cwd) takes no hooks (check-slot.mjs:492). Also, afterSeq runs before the tickets are written, so "afterSeq makes the pool read-only after the tickets are written" (plan Tests, pool error case) gives a pool error BEFORE the tickets, and the run goes outside the line. Fix: (a) crash after the counter: call the exported enqueue() in-process with a throwing afterSeq, assert that no ticket is left, then run a wrapper above the gap; (b) pool error after the tickets: no hook; hold the budget with holdTicket, wait for the wrapper's "in line:" line, chmod the pool to 0555 (restore it in finally), and expect no fake-suite start and exit 2 "cannot run: pool" with CHECK_SLOT_POOL_ERROR_MS=500 (and a run after the folder is writable again in the first case); (c) give-back race: add main(argv, env, cwd, hooks = {}) that passes beforeGiveBack, and run that case in-process, or export the give-back function and test it directly. Name the chosen signatures in Step 3/4 and in Wiring.

SHOULD FIX:
1. Add skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md (line 35, Test gate) to Affected files and to the Step 9 list. Add skill-5-ship/SKILL.md:154 ("Test (one file)" for each file that both sides changed) to the Step 9 list. Make the skill-5-ship:137 background sentence cover "Test (one file)". Update the SLOT_WAIT counts in Step 11.
2. Handle skills/bootstrap-project/templates/modules/test-review/dot-codex/skills/test-review/SKILL.md:13: add it to Affected files, and reword the reason so that it applies only to the full row. Either keep the code "INVALID (sandbox: check slot)" (test/bootstrap-project.test.mjs:689 asserts it) and exclude .codex/ from the "no rendered skill has check slot" assertion, or rename the code and add test/bootstrap-project.test.mjs to Affected files and Breaking changes.
3. State whether withLineLock is synchronous or asynchronous. The exported reclaim() must stay synchronous (check-slot.selftest.mjs:193-291 use its return value). Do the 50 ms retries for up to 10 s with await sleep between synchronous attempts in waitTurn, so that signals and the heartbeat still run.
4. Line-order test: launch each next wrapper only after the earlier one printed its "in line:" line, so the ticket numbers are A < B < C.
5. Keep a hold()/holdSlot() helper for the "Old slot files" case and for the reclaim cases of stale slot-*.lock files; holdTicket() does not replace those.

NITS:
1. Step 11: count matches (grep -o) of the new text in the edited templates, not grep -c on rendered skills (the test counts with split, bootstrap-project-check-slots.test.mjs:88).
2. Step 11: name the assertion at bootstrap-project-check-slots.test.mjs:81 ("all <n> check slots are in use") that Step 8 replaces.
3. Call sameProcess() once per distinct PID per check under the lock, and skip the caller's own PID.
4. skill-3-test:172 "retried alone" with a filtered "Test (end to end)": the background sentence names that row too.

ADD THESE EDGE CASES:
- withLineLock: EPERM/EACCES from mkdir reclaim.lock is a pool error at once, not a busy lock retried for 10 s (as reclaim() does today, check-slot.mjs:291-292).
- A folder path in `one` counts as 1 path (need 1); say so in contracts.md.

Do not change anything the validation did not flag.
```
