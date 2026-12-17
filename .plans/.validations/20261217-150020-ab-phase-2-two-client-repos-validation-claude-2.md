**Validation round:** 2

## Plan validation: 20261217-150020-ab-phase-2-two-client-repos.md

**Verdict:** NEEDS REWORK

TLDR: The round-1 fixes landed and most of them are sound: the reserved env names, the isolated setup home, the per-index output paths, the strip-commit restore, the submodule at the merge commit and the step split. Four new problems block. (1) The control run on the merge commit runs in a folder that is not a git work tree, so `check-slot.mjs` exits 2 there every time. (2) `quality.hidden.unjudged` is now a list, but phase 1 defines it as a count. (3) The per-target stop rule keeps phase 1's "at least 5 counted tickets" minimum without saying so, and one of the plan's own tests contradicts it. (4) The pnpm store that setup uses is not the store that B's session sees, so a `pnpm install` by B fails.

Scope of the review: the phase 1 plan is not merged, so I checked the phase 1 names against the phase 1 plan text. That plan changed while this review ran (for example its review folder is now a temp folder, and `runHidden()` now runs `node <repo>/.claude/scripts/check-slot.mjs`). I read the two client checkouts read-only, only for the `bootstrap.json` test commands, the `package.json` scripts and the submodule file list. This report does not name them.

### Blocking issues

1. [Edge cases / wrong data] The control copy `judge/merge` is not a git work tree, so the client's `check-slot.mjs` cannot run there.
   - Evidence: plan step 15 makes `judge/merge` with `git -C <repo> archive <merge>` plus the submodules, then the setup. It has no `git init`. `.claude/scripts/check-slot.mjs:1081-1086` runs `git rev-parse --show-toplevel` in the cwd and returns exit 2 (`... is not inside a git work tree`) when that fails. The sandbox `<root>/<key>/<pr>/judge/merge` is below the harness root, which is not a git repo.
   - Why it breaks: every control run gives exit 2 and no output file. The plan does not define "fails there too" for the control. An implementer who reads a non-zero exit as "fails" moves every B failure to `unjudged (fails on A too)`, so B's behaviour pass rate is always 100 %. An implementer who reads it as "not failed" makes the control a no-op. The test of step 15 / Tests ("fails in B's copy and also in judge/merge → unjudged") uses the fake `check-slot.mjs` (step 21), which never calls git, so the test passes and the real run breaks.
   - Fix: in step 15, make `judge/merge` a git work tree (`git init -q -b main`, `git add -A -f`, one commit, as `prepare()` does at `apps/ab-test/sandbox.mjs:158-161`), or clone `origin.git` and lay the merge tree over it. Define the control result: "fails there too" = the control run is judged and has `fail` > 0; a control run that is unjudged leaves the B failure as a failure, with a note. Add a test where the fake `check-slot.mjs` exits 2 when `git rev-parse` fails in its cwd (or runs `git rev-parse --show-toplevel` itself), so the non-git control copy would fail the test.

2. [Contracts / Breaking changes] `quality.hidden.unjudged` changes type from the phase 1 count to a list.
   - Evidence: phase 1 plan line 90 gives B's `quality.hidden` as `{ files, pass, fail, shape, behaviour, unjudged, failures }`, and line 172 says "An unjudged file counts in `unjudged`" and "`unjudged: 0`" (a number). Phase 1 line 68 counts a ticket only when "`unjudged` 0". This plan's Contracts (line 95) says "`quality.hidden` gets `unjudged` (`[{ file, why }]`)", and step 14 fills that list.
   - Why it breaks: phase 1's stop rule and its report read a number. A list breaks the `unjudged 0` test (`[] === 0` is false, so no ticket counts) or shows `[object Object]` in the tables. Breaking changes does not list this key.
   - Fix: keep `unjudged` as the phase 1 count and add a new key for the list (for example `unjudgedFiles: [{ file, why }]`). Name the key in Contracts, in step 14, in step 17 (the `unjudged` list of the report) and in step 23. Add the change to Breaking changes. Also align `parseJestJson()` with phase 1's `parseTap(text, code)` → `{ judged, … }` shape (phase 1 line 172): this plan's `empty` flag is the inverse of phase 1's `judged`, and the Reference implementation says "the same return shape".

3. [Owner decisions / Tests] The per-target stop rule keeps a minimum of 5 counted tickets without saying so, and the plan's own test contradicts that minimum.
   - Evidence: phase 1 Decisions (line 68): "Fewer than 5 counted tickets → `not decided`". A ticket counts only with `unjudged` 0. This plan (Decisions line 74, step 16) changes only "at least 4 of 6" to `Math.ceil(2 * rows.length / 3)`. Tests line 231: "with 3 rows (a target that lost tickets), 2 wins pass".
   - Why it breaks: with 5 tickets per target, one uncounted ticket gives `not decided` for that target. This plan makes uncounted tickets more likely, because a `fails on A too` file now makes `unjudged` non-zero. Under the phase 1 rule a 3-row stop rule is always `not decided`, so the test cannot see "the review part passes" (`stopRule()` gives `{ result, counted, ratio, passRate, reviewWins, why }`, which has no per-part field). `rows.length` also counts the uncounted rows, but phase 1 says "of the counted tickets".
   - Fix: state the minimum per target (for example `Math.min(5, tickets of the target)`, or "at least two thirds counted"), compute the win count from `counted`, not from `rows.length`, and decide whether a `fails on A too` file removes the whole ticket or only that file. A file-level removal is the likely intent of "a harness fault must not lower B's pass rate". Rewrite the 3-row test so that it checks `result` (or add a per-part field to the `stopRule()` result and name it).

4. [Edge cases / wrong data] B's session sees a different pnpm store than the setup, so a `pnpm install` or `pnpm add` by B fails.
   - Evidence: Decisions line 68 and step 8 put `npm_config_store_dir` = `target.store` only into `setupEnv()`. B's `envOf()` (step 8, and `apps/ab-test/side-b.mjs:49-53` today) does not set it, and B's `HOME` is a new `<runDir>/home`. pnpm writes the store path of the install into `node_modules/.modules.yaml`. A later install with another store stops with `ERR_PNPM_UNEXPECTED_STORE`. B's default store is below its new HOME.
   - Why it breaks: B pays tokens and minutes to work around an error that A never had (A's worktree used the real store), so the cost and time comparison favours A. A B run that must add a dependency can fail. The web repo also needs a dependency step to run `generate:types` after a contracts pointer move.
   - Fix: when `target.store` is set, put the same `npm_config_store_dir` into B's target env (step 8, `envOf()` with a target). Add an `envOf()` test for it. Alternative: document in Decisions that B gets no store, and record the error in the notes. The first fix is simpler and fairer.

### Non-blocking concerns

1. [Tests for logic changes] `apps/ab-test/test/metrics.test.mjs:109` checks the exact key list of `buildMetrics()`. Step 11 adds `target` and `setup`, so that test fails. `metrics.test.mjs` is not in Affected files, Tests or How to verify. Steps 11 and 12 (`buildMetrics()` keys, `unitFileCount()` with a pattern, `sideAMetrics()` writes `target`) have no test, and `side-a.test.mjs` / `test-time.test.mjs` are not named. Suggestion: add these files to Affected files and Tests, and add their `check-slot.mjs one` lines to How to verify.
2. [Discrepancy] Step 12 gives `unitFileCount(repo, merge, pattern = <the phase 1 regex>)`. Phase 1 (step 7) has `unitFileCount({ repo, merge, run })`, an object parameter, and it counts by the `.test.mjs` globs of `package.json`, with no regex. Suggestion: add `pattern = null` to the object parameter. With a pattern, count the files of `git ls-tree` that match it; with none, keep the globs of `package.json`.
3. [Discrepancy] Phase 1 now runs `node <repo>/.claude/scripts/check-slot.mjs` (the main checkout's copy) with the judge copy as cwd (phase 1 lines 71 and 172). Steps 14 and 15 run the copy's `.claude/scripts/check-slot.mjs` after a restore from the strip commit. Step 1 covers name drift, but this is a design difference. Suggestion: keep phase 1's runner path and keep only the `.claude/bootstrap.json` restore, because `loadSuite()` reads it from the git root of the cwd (`check-slot.mjs:952`, `:1087`). Or say why the plan diverges.
4. [Discrepancy] Decisions line 72 gives the web rule example as `"args": ["--reporter=json", "--outputFile={out}"]` and, in the same sentence, says the web rule uses `--outputFile.json={out}`. The Runbook (step 1) copies "the judge rules of Decisions". Suggestion: write the web example with `--outputFile.json={out}`.
5. [Discrepancy] Decisions line 78 says the default probes are `node -v` and `pnpm -v`. Contracts (line 93) gives the default `probe` `[["node","-v"]]`. Suggestion: use one default in both places.
6. [Correctness] Step 10 says "move the `const startedAt = Date.now()` line" to after the setup. The setup sits inside the inner `try` of `runB()` (`side-b.mjs:110-124`), and `buildMetrics()` reads `startedAt` outside it (`side-b.mjs:194-195`). A `const` moved into the `try` is out of scope there, so every run writes `metrics-error.txt`. On a failed setup it is not set at all. Suggestion: write `let startedAt = Date.now()` before the `try` and set it again after `runSetup()`. Make the failed-setup test also check that `metrics.json` exists with the status `failed: target setup …` (today the test checks only the exit 1, which a metrics failure also gives).
7. [Never stop processes by name / edge] During the setup, `runB()` has no handlers for SIGINT, SIGTERM or SIGHUP; they are registered only around the session (`side-b.mjs:141-142`). The setup runs detached, so a Ctrl-C during a 40 s install leaves the pnpm group running. Suggestion: register the same handlers in `runSetup()` (stop the group by its id), and say so in step 7. Step 7 also says "wait until the group is gone" after a normal exit. Say that leftover processes get SIGTERM, then SIGKILL, as `side-b.mjs:166-173` does, so the wait cannot run to `setupMinutes`.
8. [Edge] The setup runs before the strip commit. A postinstall or `prepare` script that changes a tracked file then shows up in B's diff as B's own work (`stripAgentConfig()` commits only the removals, `sandbox.mjs:304-309`). Suggestion: after the setup, run `git status --porcelain` in the tree. Commit the changes into the strip commit, or record them in `notes`.
9. [Edge] Step 6 checks "not a git checkout" with `git -C <repo>/<path> rev-parse --git-dir`. In a plain folder inside the parent work tree, this succeeds with the parent's git dir. The error still comes from `cat-file -e`, so the result is right, but the check proves nothing. Suggestion: compare `git -C <repo>/<path> rev-parse --show-toplevel` with the real path of `<repo>/<path>`. Step 6 also does not say how it reads the merge's gitlink commit (`git rev-parse <merge>:<path>`), or what happens when the PR deletes the submodule.
10. [Wiring] `report.mjs` uses `targetDir()` and `readTargets()` (step 16, `targetRows({ root, key })`), but the Wiring table lists neither for `report.mjs`. `judge()` needs `root` for `targetOf()` (Contracts: "`judge()` reads `ticket.json` `target`"), but step 19 passes `root` only to `runB()`. `checkTargets({ root, run, envFor })` has no `env` parameter for `envFor({ env, … })`. Suggestion: add the rows and the parameters.
11. [ab.mjs] `main()` returns `--ticket is required` for every command except `status` (`apps/ab-test/ab.mjs:100`). Step 19 says that `prepare` with a target needs only `--pr`, but it does not say that the `targets` command and `report --targets` skip that check. Suggestion: say so in step 18 or 19, and say what `prepare --target web --ticket 5 --pr 9001` does (refuse, or ignore `--ticket`).
12. [Edge] `parseJestJson(text, file)` must find "the `testResults` item of `file`". Vitest and Jest write an absolute `name` in the judge copy, and the file is a repo path. Suggestion: match with `path.resolve(copy, file)` (real path) and add a test case with an absolute name.
13. [Edge] Step 7 writes the setup log to `<tree>/../setup.log`. For the judge, the B copy and `judge/merge` both write `<sandbox>/judge/setup.log`, and the second run overwrites the first. Step 14 does not name the output file of the control run either. If it reuses `b-<n>-<i>.json`, it overwrites B's output. Suggestion: name both per copy (for example `merge-<i>.json`).
14. [Edge] Step 15 makes `judge/merge` "once per ticket". A half-made folder from a stopped judge is then used again. Suggestion: make it in a temp folder and rename it at the end, as `prepare()` does, or make it again when a marker file is missing.
15. [Breaking changes] `stopRule()` (a phase 1 rule change), `cleanup({ …, target })`, `writeSideA()` / `sideAMetrics()` (new `target`) and the type of `quality.hidden.unjudged` (blocking 2) are not in Breaking changes. Suggestion: list them.
16. [Edge] `RESERVED_NAMES` does not hold the other `CHECK_SLOT_*` names that `check-slot.mjs` reads (`CHECK_SLOT_PART`, `CHECK_SLOT_BUDGET`, `CHECK_SLOT_WORKERS`). A target `env` with `CHECK_SLOT_PART` makes every judge run exit 2 (`check-slot.mjs:1091-1097`). Suggestion: refuse the prefix `CHECK_SLOT_`.
17. [Docs] Step 25 adds a sentence "after the phase 1 sentence" of the roadmap line. The merged phase 1 text (phase 1 step 28) calls phase 1 "plan 2 (.plans/20261217-145346-ab-round-1-same-plan.md)". Suggestion: say "after the plan 2 sentence" and use the same word in the new sentence ("plan 3 (phase 2)"), so the line does not use two names for one plan. The parent plan has no item for this plan yet. Round 1 F19 left that edit to the conductor; it is still missing.

### Edge cases the plan should address

- A `fails on A too` file with a control copy that cannot run. Without a defined rule, this decides whether B's failures count at all (blocking 1).
- B adds a dependency without an updated lockfile. The judge copy's `pnpm install --frozen-lockfile` then fails, and `judge` exits 1 with `judge setup failed`, so the ticket has no hidden result. Say whether this counts as a B behaviour failure or as unjudged.
- Ctrl-C or SIGTERM during the setup of `run-b` or `judge` (non-blocking 7).
- A second `judge` call for `b-2` after `judge/merge` exists. Reuse is fine, but its setup must not run again in a half-made folder (non-blocking 14).
- A target ticket whose PR deletes or adds a submodule (no gitlink in the base, or none in the merge).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated. Existing `apps/ab-test` signatures match (`hiddenPaths`, `prepare`, `envOf`, `DENY`, `claudeArgs`, `runB`, `buildMetrics`, `statusLines`, `cleanup`, `KILL_WAIT_MS`). `unitFileCount()` and the check-slot runner path differ from the current phase 1 text (non-blocking 2 and 3).
- [ ] Reference implementation mirrored, deviations justified. `parseJestJson()` "same return shape" does not hold against phase 1's `parseTap()` (blocking 2).
- [ ] Breaking changes for changed symbols listed (consumer search done: `grep -rln` over `apps`, `.claude/scripts` and `test` finds the consumers only in `apps/ab-test/`). The `unjudged` type, `stopRule()`, `cleanup()` and the side-a functions are missing.
- [ ] Wiring & registration matches the code. `report.mjs` imports, `judge()` `root` and the `checkTargets()` `env` are missing (non-blocking 10).
- [x] Scope stays inside the goal; no open decision is taken silently. The parent plan has no open decisions.
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no HTTP endpoint). The command tests cover the bad-key and bad-file exits.
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change).
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected (the plan names only "web repo" and "api repo", PR numbers and made-up example paths; real values stay in the local targets file).
- [x] Global rules affect every project respected.
- [x] Never stop processes by name respected (process-group stops). The signal gap in non-blocking 7 is about a stop that never happens, not a stop by name.
- [ ] Tests for logic changes respected (`metrics.test.mjs` key list, `unitFileCount()` and `sideAMetrics()` have no new cases; the control-run test cannot fail on the real defect).
- [x] Docs: current state only respected.
- [x] Contracts respected (no shared contract source in the project).
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38`; no deny rule matches; no runner command outside the test line).

```
Update the plan at .plans/20261217-150020-ab-phase-2-two-client-repos.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 15, make judge/merge a git work tree (git init -q -b main, git add -A -f, one commit, as prepare() does), because check-slot.mjs exits 2 outside a git work tree. Define the control result: "fails there too" = the control run is judged and has fail > 0; an unjudged control run leaves the B failure as a failure, with a note. Make the fake check-slot.mjs of the tests run `git rev-parse --show-toplevel` (exit 2 when it fails), so a non-git control copy fails the test. (evidence: .claude/scripts/check-slot.mjs:1081-1086; plan step 15)
2. Keep quality.hidden.unjudged as the phase 1 count and put the file list in a new key (for example unjudgedFiles: [{ file, why }]). Update Contracts, steps 14, 17 and 23, and Breaking changes. Align parseJestJson() with phase 1's parseTap(text, code) → { judged, … } shape. (evidence: phase 1 plan lines 68, 90, 172; this plan line 95)
3. State the per-target minimum of counted tickets for the stop rule (phase 1 needs 5 counted tickets, and a target has 5 tickets). Compute the review-win count from counted tickets, not rows.length. Decide whether a "fails on A too" file removes the whole ticket from the count or only that file. Rewrite the 3-row stopRule() test so that it checks an observable field. (evidence: phase 1 plan line 68; this plan line 74, step 16, Tests line 231)
4. Put npm_config_store_dir = target.store into B's target env too (envOf() with a target), so a pnpm install by B does not stop with ERR_PNPM_UNEXPECTED_STORE against the node_modules that the setup linked from the target store. Add an envOf() test for it. (evidence: plan Decisions line 68, step 8; apps/ab-test/side-b.mjs:49-53)

SHOULD FIX:
1. Add apps/ab-test/test/metrics.test.mjs (exact key list at line 109), side-a.test.mjs and test-time.test.mjs to Affected files, Tests and How to verify, with cases for the new buildMetrics() keys, unitFileCount() with a pattern and sideAMetrics() writing target. (evidence: apps/ab-test/test/metrics.test.mjs:109)
2. Write unitFileCount() as phase 1's object form plus pattern = null (with a pattern: count the matching ls-tree files; without one: the package.json globs). (evidence: phase 1 plan step 7; this plan step 12)
3. Keep phase 1's runner path node <repo>/.claude/scripts/check-slot.mjs, or say why the plan diverges; keep the .claude/bootstrap.json restore. (evidence: phase 1 plan lines 71, 172; check-slot.mjs:952, 1087)
4. Write the web judge rule example with --outputFile.json={out}. Use one default probe list in Decisions and Contracts. (evidence: plan lines 72, 78, 93)
5. In step 10, declare `let startedAt = Date.now()` before the try and set it again after runSetup(). In the failed-setup test, check that metrics.json exists with the status failed: target setup. (evidence: apps/ab-test/side-b.mjs:109-124, 194-195)
6. In step 7, stop the setup group on SIGINT, SIGTERM and SIGHUP of the harness, and send SIGTERM, then SIGKILL, to leftover processes after a normal exit. (evidence: apps/ab-test/side-b.mjs:141-142, 166-173)
7. After the setup, check git status --porcelain in the tree and commit the changes into the strip commit (or note them), so that setup output never counts as B's diff. (evidence: apps/ab-test/sandbox.mjs:304-309)
8. In step 6, check for a real submodule checkout with rev-parse --show-toplevel (not --git-dir), read the merge gitlink with git rev-parse <merge>:<path>, and say what happens when the PR adds or deletes a submodule.
9. Wiring: add report.mjs as an importer of targetDir() and readTargets(); pass root to judge(); give checkTargets() an env parameter. (evidence: plan Wiring table, steps 3, 16, 19)
10. Say that the targets command and report --targets skip the --ticket check, and what prepare --target does with an extra --ticket. (evidence: apps/ab-test/ab.mjs:100)
11. Match the testResults item by the absolute path in the judge copy, and add a test with an absolute name.
12. Name the control run's output files and setup log apart from B's (for example merge-<i>.json, judge/merge-setup.log). Build judge/merge in a temp folder and rename it at the end.
13. Add stopRule(), cleanup(), writeSideA()/sideAMetrics() and the unjudged type to Breaking changes.
14. Refuse every env name with the prefix CHECK_SLOT_ (CHECK_SLOT_PART makes every judge run exit 2). (evidence: check-slot.mjs:1091-1097)
15. In step 25, add the sentence after the "plan 2" sentence of the merged roadmap line and use the same naming.

ADD THESE EDGE CASES:
- B adds a dependency without a lockfile change: the judge copy's frozen install fails. Say whether that counts as unjudged or as a B failure.
- Ctrl-C during the setup of run-b or judge.
- A second judge call after judge/merge exists (reuse, or a half-made folder).
- A PR that adds or deletes a submodule.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

/Users/gorantubic/Workspace/claude-config/.plans/.validations/20261217-150020-ab-phase-2-two-client-repos-validation-claude-2.md
