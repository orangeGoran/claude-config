**Validation round:** 2

## Plan validation: 20261217-145346-ab-round-1-same-plan.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes (F1 to F23) landed as written. The symbols, signatures and paths of the plan match the code, with two exceptions that would give wrong data in the report: the Codex `duration` shape and the TAP error lines. Both are spec fixes in steps 6 and 16. Neither needs a redesign.

### Blocking issues

- [Discrepancy / wrong data] The Codex `duration` field is an object, not a number. Step 6 says "start = the line timestamp − `duration`", and the test gives "`duration` 1236 s". A real rollout has `"exit_code":0,"duration":{"secs":0,"nanos":4125}` on each `CommandExecution` item. Evidence: `~/.codex/sessions/2026/12/16/rollout-2026-12-16T23-29-40-01a280f9-bc5a-7522-babb-194946a4cea5.jsonl` (the file that Context line 52 cites; grep of the `duration` values only). Why it breaks: code that does `ts - duration` gets NaN for every Codex test call, so all Codex queue and run time is lost or NaN in the A time table. A fake that writes a number passes the test, and the Harness constraints promise real shapes. Fix: in Context, step 6 and the test, write `duration` as `{ secs, nanos }` (seconds = `secs + nanos / 1e9`). Make the fake rollout use that shape. Add a test where `duration` is missing or not an object, and say that such a call is unsplit.
- [Discrepancy / wrong data] Step 16 `parseTap()` does not match the TAP output of `node --test --test-reporter=tap`. (1) Node writes a multi-line error message as a YAML block scalar: the line is `error: |-`, and the text is on the indented lines after it. An assertion message (`Expected values to be strictly equal:` …) is multi-line, so "the first `error:` line" gives `|-`. (2) The reporter always prints `# pass <n>` and `# fail <n>`, also for a file that fails to load. A load failure shows as `not ok 1 - <file>` with `error: 'test failed'` and the child's stderr (`SyntaxError: … does not provide an export named …`) as `# ` comment lines. So "no `# pass` line → `load`" never fires, and `classify()` sees `test failed` → `behaviour`. That is the main shape case. (3) A failed `describe` suite also prints its own `not ok` line, so `failures.length` can be larger than `# fail`. Evidence: plan step 16 and Tests (`parseTap()` "on a fixed TAP text"). The Node TAP reporter (`lib/internal/test_runner/reporter/tap.js`, `jsToYaml`) writes `|-` for a string with a line break. This was not run here: the test-line hook and the no-write limit block a live `node --test`. Why it breaks: shape failures land in `behaviour`, so the B pass rate falls and the stop rule can say `stop` for the wrong reason. A hand-written TAP fixture would pass with the wrong parser. Fix: in step 16, read the message as the first non-empty line after `error: |-` (or the quoted value of a one-line `error:`). Run `classify()` on the error text plus the `# ` comment lines of a failed file-level test. Count only the `not ok` lines whose YAML `failureType` is not `subtestsFailed`. Take `pass` and `fail` from the `# pass` and `# fail` lines. In Tests, take the fixtures from real output: run `node .claude/scripts/check-slot.mjs one --test-reporter=tap <file>` once on a made-up failing file during step 25, and copy that output into the test (with made-up names). Include a load-failure fixture (a missing export) that must give `shape`.

### Non-blocking concerns

- [Design / isolation] Step 16 runs `node .claude/scripts/check-slot.mjs one …` with cwd set to the judge copy, so it runs B's copy of `check-slot.mjs`. B can change or break that file, and it feeds the machine-wide pool. `main()` takes the root from `git rev-parse --show-toplevel` of the cwd (`.claude/scripts/check-slot.mjs:1082`), and the suite command from `<root>/.claude/bootstrap.json` (:953). Suggestion: run `<repo>/.claude/scripts/check-slot.mjs` (the main checkout's copy) with cwd set to the judge copy. Round 1 PRs #332 and #335 change only the template copy `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs`, so B is likely to edit a check-slot file.
- [Signature gaps] Some signatures in the steps miss inputs that the step needs. (1) `writeSideA({ dir, slug, deps })` (step 11) has no `repo`, but step 12 has the option `--repo` and step 10 needs `repo` (ticket.json `repo` or `--repo`). (2) `runHidden({ copy, files, env, run })` (step 16) writes to `<dir>/judge/b-<n>-tap/` but gets no `dir` or `n`. (3) `rollouts({ codexDir, from, to })` (step 8) has no cwd filter. Step 10 filters by the Worktree path: say that this filter takes the path, its real path and paths below it, as `inRoot()` of `codexRunUsage()` does (`run-stats.mjs:90-92`). (4) `checkSlotCalls({ lines, tasksText })` (step 5) says `tasksText(file)` "also gives `mtimeMs`". Give the return shape: `{ text, mtimeMs }` or null.
- [Contracts] The side A key list (Contracts, second bullet) has no `v` and no `plan`. Add `v: 1` and `plan: null`, so A and B files have the same keys and the `v` rule holds.
- [Tests / data] `roundRows({ root, round })` reads the repo's `tickets.json`, which holds real ticket numbers (290, 344, …). The `report` command test then needs sandboxes named after the real tickets, or shows only `not run`. Give `roundRows()` and `writeReport()` a `tickets` input (default: the repo file), so tests use `9001`.
- [Coverage] Step 5 reads only the main session transcripts. A check-slot call made inside a subagent (`<session id>/subagents/*.jsonl`) is not counted. Either count it, or write the gap into `notes` and the docs.
- [Docs] `docs/ab-test.md:40` says "Plan 3 reads them from the merge commit at judge time". Step 26 replaces only line 5 and line 98. The Hard rules line says all such sentences go, so add line 40 to step 26. The header comment of `apps/ab-test/side-b.mjs:1` ("with only the ticket text") also becomes wrong after step 3.
- [Public repo] Context line 50 holds a home-specific path (`/private/tmp/claude-501/-Users-<owner>-Workspace-worktrees-…`, with the real user name). The plan file goes to the public repo. Write it as `<tmp>/claude-<uid>/<project folder>/…`.
- [Tests] The real `runHidden()` path is never tested, because the judge tests pass `deps.runHidden`. Add a unit test that gives `runHidden()` a fake `run` and checks the argument array (`.claude/scripts/check-slot.mjs`, `one`, `--test-reporter=tap`, `<file>`), `CHECK_SLOT_NO_REMOTE=1`, and the TAP file name with `__`.
- [Wording] The `diffStat()` test (Tests, metrics) says the merge of `fakeRepo()` "counts `src/a.mjs`". The merge also adds `src/a.test.mjs` (`apps/ab-test/test/ab-helpers.mjs`, `fakeRepo()`), so the count is 2 files with excludes, and 2 plus the `.plans/` files without them. Name both files, so the assertion is exact.
- [Edge] `started after <s>s` is printed only once, for the first part (`check-slot.mjs:1595-1600`). In a multi-part call (a `one` call with more than 20 paths, or shards), later parts can wait after part 1 starts, and that wait counts as run time. Count such calls apart, or mark them in `notes`.

### Edge cases the plan should address

- A run through check-slot's `no line (…)` path (`check-slot.mjs:1206`) prints no start line in the documented form. It is unsplit by the rule, which is correct, but a test should pin it.
- A `judge` call that stops at the Codex quota after the hidden tests ran writes nothing, so the next call runs all hidden tests again (minutes of test line time). Keep the hidden result (for example `judge/b-<n>-hidden.json`) and reuse it when the copy's result commit is the same.
- The blind review runs `codex exec -s read-only -C <sandbox>/judge/review-b-<n>/`. A read-only sandbox can still read the parent folders (`judge/b-<n>`, `runs/`), and the folder name says `b`. Use a neutral temp folder outside the sandbox (for example `os.tmpdir()/ab-review-<random>`) and remove it after the review.
- The plan session minutes include the owner's think time in the planning chat, and that time goes into `wallMin` of A. The report should show plan minutes apart (it does, in the time table) and say that A's `wallMin` includes them.
- The `/tmp` output files were checked only for the run of #357. For the Dec 15 runs (#332, #335), the files may be gone after a restart, which makes every call unsplit. The report should show the unsplit share per ticket, so a reader does not read 0 queue time as "no wait".

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (checked: `ab.mjs` `OPTIONS`, `USAGE`, `statusLines()`, guard at :100; `side-b.mjs` `runB()`, `promptOf()`, `KILL_WAIT_MS`; `metrics.mjs` `diffStat()`, `buildMetrics()`, `writeMetrics()`; `sandbox.mjs` `takeLock()`, `freeLock()`, `STRIP`, `isStripped()`, `defaultRun`, `GIT_OPTS`, `TEST_PATH`; `quota.mjs` `quotaCheck()`; `run-stats.mjs` `runStats()`, `LAUNCHED_RE`, `launchedMs()`, `firstLine()`, `dayFiles()` (not exported); `run-usage.mjs` `weightOf()`; `check-slot.mjs` `say()` lines, `WAIT_TAIL` :1037, `splitArgs()`, `waitFor()`; `suite-mark.mjs` scope line :938; `docs/ab-test.md:98`; `metrics.test.mjs:109`; hidden test counts of #357, #347, #349, #332 and #335; #311 sandbox base = `1074ac48^1`). Exception: the Codex `duration` shape (blocking 1).
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `runB(`, `buildMetrics(`, `diffStat(`, `statusLines(` are used only in `apps/ab-test/`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (parent plan: "Open decisions: None")
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no HTTP API; the command tests cover success, bad input, refused runs and the quota stop)
- [x] Restart after dashboard changes respected (no file of `apps/dashboard/` changes)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (Context line 50 path; non-blocking)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (`docs/ab-test.md:40` and the `side-b.mjs` header are not in step 26; non-blocking)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and in `RUN_EXTRA_ALLOW`; no deny rule matches; no raw test runner command)

Not verified: the exact text of the Claude Code background tool result and of the `/private/tmp/.../tasks/*.output` files (Context line 50). Proof: one real transcript line and one output file head, as the Context says they were read. The TAP shapes in blocking 2: proof is one `check-slot.mjs one --test-reporter=tap` run on a failing file, which step 25 can do.

```
Update the plan at .plans/20261217-145346-ab-round-1-same-plan.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Write the Codex CommandExecution `duration` as an object `{ secs, nanos }` (seconds = secs + nanos / 1e9) in Context ("The Codex rollouts" bullet), step 6 and the test-time test ("duration 1236 s" becomes `{ secs: 1236, nanos: 0 }`). Make `fakeRollout()` write that shape. Add a test in which `duration` is missing or not an object: that call is unsplit. (evidence: a real rollout line `"exit_code":0,"duration":{"secs":0,"nanos":4125}` in ~/.codex/sessions/2026/12/16/rollout-2026-12-16T23-29-40-01a280f9-bc5a-7522-*.jsonl)
2. Rewrite step 16 `parseTap()` for the real node TAP output. Read a multi-line error from the indented lines after `error: |-` (a one-line `error:` keeps its quoted value). For a file-level failure (`error: 'test failed'`), classify by the `# ` comment lines of the child's stderr (for example `SyntaxError: ... does not provide an export named`). Do not count `not ok` lines with `failureType: 'subtestsFailed'` (suites). Take pass and fail from `# pass` and `# fail`, and drop the "no `# pass` line → load" rule, or keep it only for output that has no TAP at all. In Tests, use fixtures copied from one real `node .claude/scripts/check-slot.mjs one --test-reporter=tap <file>` run on a made-up failing file (made-up names). Add one load-failure fixture (a missing export) that must give `shape`, and one assertion fixture that must give `behaviour`. (evidence: plan step 16; node TAP reporter jsToYaml writes `|-` for a string with a line break; the reporter always prints `# pass`)

SHOULD FIX:
1. In step 16, run the main checkout's `<repo>/.claude/scripts/check-slot.mjs` with cwd set to the judge copy, not B's copy of the script. (evidence: .claude/scripts/check-slot.mjs:1082 and :953 take the root and the command from the cwd)
2. Complete the signatures: give `writeSideA()` a `repo` input (step 11); give `runHidden()` the output folder (step 16); say in step 10 that the Worktree filter of `rollouts()` takes the path, its real path and paths below it (as `codexRunUsage()` does, run-stats.mjs:90-92); give the return shape of `tasksText(file)` as `{ text, mtimeMs }` or null (step 5).
3. Add `v: 1` and `plan: null` to the side A key list in Contracts.
4. Give `roundRows()` and `writeReport()` a `tickets` input (default: apps/ab-test/tickets.json), so the report tests use ticket 9001.
5. In step 5, count check-slot calls in the subagent transcripts too, or write the gap into `notes` and docs/ab-test.md.
6. Add docs/ab-test.md:40 ("Plan 3 reads them ...") to step 26, and update the header comment of apps/ab-test/side-b.mjs ("with only the ticket text") in step 3.
7. Replace the user-specific path in Context ("The records that the test time split reads", first bullet) with `<tmp>/claude-<uid>/<project folder>/...`.
8. Add a unit test of the real `runHidden()` with a fake `run`: the argument array, CHECK_SLOT_NO_REMOTE=1 and the TAP file name.
9. In the metrics test, name both changed files of fakeRepo()'s merge (src/a.mjs and src/a.test.mjs) and give the exact counts.
10. Count a check-slot call with more than one part apart, or note it: `started after` is printed only for the first part (check-slot.mjs:1595-1600).

ADD THESE EDGE CASES:
- A check-slot run through the `no line (...)` path (check-slot.mjs:1206) is unsplit; add a test.
- A judge call that stops at the Codex quota keeps the hidden-test result (for example judge/b-<n>-hidden.json) and reuses it on the next call when the result commit is the same.
- The blind review runs in a neutral temp folder outside the sandbox, so Codex cannot read judge/b-<n> or runs/, and the folder name does not say "b".
- The report says that A's wallMin includes the plan session minutes (owner think time in the chat).
- The report shows the unsplit share per ticket, so a missing /tmp output file never reads as zero queue time.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

/Users/gorantubic/Workspace/claude-config/.plans/.validations/20261217-145346-ab-round-1-same-plan-validation-claude-2.md
