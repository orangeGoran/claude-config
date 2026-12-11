**Validation round:** 3

## Plan validation: 20261211-202116-test-line.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round 2 changes hold. The line lock with retry, the counter, `splitArgs`, the budget drop rule, the "ticket gone" rule and the signal rule are consistent with the code they mirror. Every file, line, function and command that the plan names exists, and How to verify has allow rules. There is one blocking gap. The plan says all three test rows start in the background, but it puts that rule only in the AGENTS.md paragraph. The skill texts that run "Test (one file)" do not say it, but they do say it for "Test (full)" at each place. A foreground call that waits behind a 12-part suite hits the 2-minute Bash default and is killed (exit 143). The other findings are gaps in the spec (the `reclaim()` refactor, a pool error during a run, `one` parts outside the line, test fixtures).

### Blocking issues

- [Edge case / consumers] The background rule for "Test (one file)" is only in the AGENTS.md paragraph (Step 7, plan line 122). Breaking changes (plan line 108) says the rendered paragraph reaches every consumer. But the skills repeat the background rule for "Test (full)" at each place, and they say nothing for "Test (one file)". The template test counts that repeated sentence per skill (`test/bootstrap-project-check-slots.test.mjs:86-88`). — Evidence: these lines run "Test (one file)" with no background text: `skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:38` (the scoped run of each step; the background text there is only for the "Test (full)" fallback), `skill-3-test/SKILL.md:73` (item 2a.1, same), `skill-4-verify/SKILL.md:58`, `:93`, `:111`, `skill-auto-pipeline/unit-suite.md:58` (Flaky rule), `:59` (Fix round), `modules/test-review/dot-claude/agents/test-reviewer.md:48`, and the filtered e2e run of `skill-3-test/SKILL.md:81`. Step 9 adds the background rule only to the Scoped gate (`unit-suite.md:21`). — Why it breaks: a call with no `run_in_background` gets the Bash default timeout of 120 s. It is killed when it waits behind a 12-part full suite (plan example: a 62 s wait already, with one other run). The wrapper gets SIGTERM, gives back its ticket and exits 143. The session sees a failed test run and loses its place in the line. The more sessions run at the same time, the more often this happens, and the plan exists for that case. — Fix: in Step 9, add the background sentence ("start it in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for its notification: the row can wait in the test line first") to each "Test (one file)" place listed above, and to the filtered "Test (end to end)" run of skill-3-test 2b.1. List those files in Affected files (`skill-4-verify/SKILL.md`, `test-reviewer.md` are missing). In Step 11, count the new places in `SLOT_WAIT` (or add a second constant for the one-file sentence).

### Non-blocking concerns (Should fix)

- [Spec gap] Step 3 says "`reclaim()` runs inside it [withLineLock]". Today `reclaim()` takes `reclaim.lock` itself with `mkdirSync` and returns 0 on `EEXIST` (`check-slot.mjs:287-295`). If it runs unchanged inside `withLineLock`, it finds its own lock and frees nothing. The kept tests call `reclaim(dir, staleMs, { beforeSlot })` as a function that takes the lock: `check-slot.selftest.mjs:217` ("a fresh reclaim lock blocks"), `:268` (the `beforeSlot` hook, stalled holder), `:281`. — Suggestion: state the new split. For example: `withLineLock(dir, fn, { beforeWrite })` owns `mkdir`, `breakReclaimLock`, the token and `holds()`. `reclaim(dir, staleMs, holds)` becomes the body without the lock. Tests 217, 268 and 281 move to `withLineLock` and keep the `beforeSlot`-style hook. Name the new signature in Wiring.
- [Edge case] A pool error after `enqueue` succeeded (for example `ENOSPC` or `EACCES` in `waitTurn`, `startHead`, the heartbeat or the `run` rewrite) is not specified. Today `acquire()` turns any error into `{ poolError }` before anything runs (`check-slot.mjs:412-414`), and the suite then runs with no slot. With parts, some parts may already run. Running the rest "no line" breaks the budget, and failing the whole run loses finished parts. — Suggestion: one rule in Context and Step 4. For example: an error before the first part starts → `no line (pool: <code>)` as today; an error after a part started → the remaining parts wait for the running parts, then run one at a time with the last worker count, with a stderr line. Add one test.
- [Edge case] `one` with more than 20 paths and no line (`CI`, nested, pool error): the plan does not say if the parts run at the same time (as shards run with no slot today, `check-slot.mjs:556-572`) or one by one, nor their worker count. Today a run with no slot gives each child `CHECK_SLOT_WORKERS` or all cores (`check-slot.mjs:538`). — Suggestion: state it (for example "with no line, the parts run one after the other with the no-line worker count") and add the case to the "nested and CI" test.
- [Tests] The order tests need a wrapper id in the fake log, but the fake suite writes only `start <ms>` and `end <ms>` (`check-slot.selftest.mjs:40`, `:51`), and it takes its shard only from `--shard=` (`:36`). The test "the line order: three wrappers … in the order they came (from `FAKE_LOG` start lines)" (plan line 143) cannot tell the wrappers apart. "the fake suite logs its shard number" (plan line 144) is a fixture change that no step names. — Suggestion: in Step 5, name the fixture change: `FAKE_LOG` lines become `start <ms> <FAKE_ID or shard>`. `maxOverlap()` (`:109-115`) reads only the first two fields, so it keeps working.
- [Tests] Step 5 keeps "the stale, reclaim, signal, killed-wrapper and exit-code cases". It does not say what replaces `CHECK_SLOTS: '1'`, which these kept cases use to make the line full: `check-slot.selftest.mjs:375` (wait), `:451` (stale), `:480` and `:513` (killed wrapper), `:541` (CI=false/0 wait), `:712` (signal during the wait). It also does not name the heartbeat case (`:386`), the release case (`:406`) or the pool-folder case (`:563`). After the change `CHECK_SLOTS` is not read, so these cases pass or fail by chance (default budget 4 with `CHECK_SLOT_CORES=8`, need = 4 for a suite with no shards). — Suggestion: say "replace `CHECK_SLOTS` with `CHECK_SLOT_BUDGET` (or a held ticket) in every kept case" and list those cases.
- [Tests] The budget-drop test (plan line 146) uses `budget.json`. `CHECK_SLOT_BUDGET` comes before `budget.json` (Step 2), so the test must not set `CHECK_SLOT_BUDGET`, and `CHECK_SLOT_CORES` must be at least 4, or the budget is cut. A need of 4 exists only for a suite with no shards and a budget ≥ 4 (`needOf` rules). Also, the "new ticket with need 1 waits until it ends" part proves nothing new: it is behind the waiting need-4 ticket by FIFO anyway. — Suggestion: write the setup into the test line (`budget.json` 4, cores 8, a `full` with no shards as the running ticket). Make the third ticket arrive when no other ticket waits, so its wait proves that in-use > the new budget blocks it.
- [Tests] Step 9 rewrites the Scoped gate's "fewer files ran" sentence. The existing test asserts the exact text `'when fewer files ran than were given, run one call per file'` (`test/bootstrap-project-check-slots.test.mjs:227`), and Step 11 does not name that test. — Suggestion: Step 11 also updates the strings of the test at line 214 (Scoped gate) and the "may not use" message at line 72 (`(only test and testE2e)`, which Step 6 changes to name three keys).

### Nits

- [Spec] `splitArgs` with 20 paths or fewer: the plan says each part is "options then its paths". This moves options that came after a path, for example `one a.test.mjs --test-name-pattern=x`. That can change what the runner does when it has positional rules. Also an option value that names an existing folder (jest `--rootDir src`) becomes a path. Suggestion: with one part, pass the arguments as given. Cut and reorder only when there are more than 20 paths.
- [Contracts] " (no <workers> mark…)" goes "at the end of the first line of a run" (plan line 59). For a run that waits, the first line is the `in line:` line (example step 2). Say "at the end of the suite line (`<suite>: 1 ticket …` or `<suite>: <n> parts …`)".
- [Spec] `commandProblem(cmd, suite)`: give a default for `suite` (not `one`). The kept test calls it with one argument (`check-slot.selftest.mjs:145`).
- [Process] Step 13 edits `.plans/20261211-202116-test-line-parent.md` and the "Test line" line of `docs/roadmap.md` (line 42). In the main checkout, the parent plan is still untracked and the roadmap change is not committed (git status). The worktree comes from `origin/main`, so both must be pushed before the launch, or Step 13 has nothing to edit.

### Edge cases the plan should address

- A one-file run in the foreground that waits longer than the Bash timeout: the blocking item above.
- A pool error after some parts of a run started.
- `one` parts with no line (CI, nested).
- An option whose value is an existing path (moved or cut away from its option).

### What I checked and found correct

- Every named symbol exists as stated: `SUITES`, `MARKS`, `parseArgs`, `suiteCommand`, `commandProblem`, `shardCount`, `fairShare`, `fillMarks`, `slotCount`, `reclaim` (with `beforeSlot`), `breakReclaimLock`, `restoreIfFresh`, `countRunning`, `tryAcquire`, `release`, `acquire`, `startChild`, `loadSuite`, `noSlotReason`, `main` (`check-slot.mjs:65-597`). The temp regex today is `/^\.tmp-(\d+)-\d+$/` (`:314`), so the new `/^\.tmp-(\d+)-/` is needed for the `t`/`r` names. The "Test (one file)" row comes from `cmd.testScoped`.
- `render.mjs`: `SLOT_MARKS`/`SLOT_KEYS` (`:191-192`), the three comments (`:533`, `:680`, `:752`), `slotSuite`/`cell` (`:681-685`), `CHECK_SLOT_RULE` in `allow` (`:715`) and in `runExtra` (`:753`). The `<file>` mark is removed before the shell-operator check (`:188`).
- The consumers of `fairShare`/`slotCount`/`tryAcquire` are only the template script, its self-test and their repo copies. No dashboard code reads `~/.cache/claude-check-slots`. The other `test/` files name only `check-slot.mjs full` (fresh-sessions `:323`, `:430`; suite-cut `:85`; pipeline-skill `:339`, explicit imports), and the plan does not change any of these.
- The template self-test runs inside `npm test` through `test/bootstrap-project-check-slots.test.mjs:25`. It clears `CHECK_SLOT*` and `CI` (`check-slot.selftest.mjs:58`), so the How to verify full run tests the new script, also inside the repo's old slot.
- The rows named in Steps 8-10 exist: `AGENTS.md.tmpl:101`, `skill-3-test/SKILL.md:73,159`, `skill-2-implement/SKILL.md:38,72`, `skill-5-ship/SKILL.md:137`, `unit-suite.md:21,50`, `phase-verify.md:21`, `auto-pipeline.sh:481`, `skill-6-finish/SKILL.md:72`, `checklist.md:22,79,83`, `contracts.md:80,202,243`.
- How to verify: `Bash(node --test*)` (`.claude/settings.json:41`), `Bash(node .claude/scripts/check-slot.mjs *)` (`:38`) and `Bash(node .claude/scripts/changelog-validate.mjs*)` (`:49`) match the 4 commands. No deny rule (`:55-70`) matches. Each command can fail.
- Hard rules: no `apps/dashboard/` change (no restart needed), Node built-ins only, generic fixtures (`acme-web`, `Ana Example`), the root `CLAUDE.md` does not change, processes are stopped by PID, the tests are named, the docs describe the current state only. The plan takes no open decision (taking turns stays open), and it agrees with the parent plan and the roadmap.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [ ] Reference implementation mirrored, deviations justified (the `reclaim()` lock split is not stated)
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code (the new `reclaim`/`withLineLock` signatures are not named)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (n/a: no HTTP endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (fixture id, `CHECK_SLOTS` replacement and the budget-drop setup are not specified)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261211-202116-test-line.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add the background rule to every skill place that runs "Test (one file)" or a filtered "Test (end to end)". Today the rule is only in the AGENTS.md paragraph, and a foreground call that waits in the line is killed at the 120 s Bash default (exit 143). Places: skill-2-implement/SKILL.md:38 (the scoped run itself), skill-3-test/SKILL.md:73 (2a.1, the scoped run itself) and :81 (2b.1), skill-4-verify/SKILL.md:58, :93, :111, unit-suite.md:58 (Flaky rule) and :59 (Fix round), modules/test-review/dot-claude/agents/test-reviewer.md:48. Add skill-4-verify/SKILL.md and test-reviewer.md to Affected files, extend Step 9, and count the new sentences in Step 11 (SLOT_WAIT or a new constant). (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-2-implement/SKILL.md:38; test/bootstrap-project-check-slots.test.mjs:86-88)

SHOULD FIX:
1. State how reclaim() and withLineLock() split the lock. Today reclaim() takes reclaim.lock itself and returns 0 on EEXIST, so inside withLineLock it would free nothing. Name the new signatures (for example withLineLock owns mkdir, the break and holds(); reclaim(dir, staleMs, holds) is the lock-free body), and move the tests at check-slot.selftest.mjs:217, :268, :281 to withLineLock. (evidence: check-slot.mjs:287-295)
2. Add a rule and a test for a pool error after enqueue (in waitTurn, startHead, the run rewrite), before and after a part started. (evidence: check-slot.mjs:412-414)
3. State how `one` parts run with no line (CI, nested, pool error): one by one or together, and with which worker count. Add the case to the nested/CI test. (evidence: check-slot.mjs:538, :556-572)
4. In Step 5, name the fixture change: FAKE_LOG lines carry an id (FAKE_ID or the shard), so the order tests can tell wrappers and parts apart. maxOverlap still reads two fields. (evidence: check-slot.selftest.mjs:36, :40, :51, :109-115)
5. In Step 5, replace CHECK_SLOTS in every kept case with CHECK_SLOT_BUDGET or a held ticket, and name the heartbeat, release and pool-folder cases. (evidence: check-slot.selftest.mjs:375, :386, :406, :451, :480, :513, :541, :563, :712)
6. Make the budget-drop test concrete: budget.json 4 with CHECK_SLOT_CORES 8, no CHECK_SLOT_BUDGET, a `full` with no shards as the 4-core ticket. Make the need-1 ticket arrive when no other ticket waits, so that its wait proves that in-use > the new budget blocks it. (evidence: plan line 146; Step 2 order of the budget sources)
7. In Step 11, also update the Scoped gate strings of the test at test/bootstrap-project-check-slots.test.mjs:227 and the "may not use" message at :72. (evidence: those lines)

NITS:
1. splitArgs: with 20 paths or fewer, pass the arguments as given. Reorder and cut only when there are more than 20 paths.
2. Contracts: put "(no <workers> mark…)" at the end of the suite line, not "the first line of a run" (a waiting run prints the in-line line first).
3. commandProblem(cmd, suite): give suite a default that is not `one` (check-slot.selftest.mjs:145 calls it with one argument).
4. Make sure the parent plan and the roadmap line are on origin/main before the launch: Step 13 edits them in a worktree from origin/main.

ADD THESE EDGE CASES:
- A one-file run in the foreground that waits longer than the Bash timeout.
- A pool error after some parts of a run started.
- `one` parts with no line (CI, nested).
- An option whose value is an existing path.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

/Users/gorantubic/Workspace/claude-config/.plans/.validations/20261211-202116-test-line-validation-claude-3.md
