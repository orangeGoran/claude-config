**Validation round:** 2

## Plan validation: 20261218-135732-ab-judge-v3-acceptance-tests.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are present, and most sections agree with each other. Three blocking gaps remain. (1) The writers and triages can read the other worktrees of the main checkout, which hold A's merged code, and the leak scan does not flag those reads. (2) The name-guess check, which targets the main bias of the round 1 shape failures, does not match how Node reports a missing import. (3) Two round 1 fixes contradict each other: the leftover-file removal and the name-collision check.

### Blocking issues

- [Isolation / leak] The writer and triage sessions do not get the other worktrees of the main checkout: no deny rule and no leak needle. Evidence: step 6 builds `claudeArgs({ model, repo, sandbox: dir, extra: [dir] })` with no `others`, and the leak decision gives `leakNeedles({ repo, pr, sandbox, tree, ownDir })` with no `others`. On `main`, `runB()` passes both: `apps/ab-test/side-b.mjs:142` (`otherWorktrees(repo)`), `:186` (`others` into `claudeArgs()`), `:252` (`others` into `leakNeedles()`). `DENY()` at `side-b.mjs:47-53` denies other worktrees only when they are passed in. Also `metrics.mjs:103-112`: the "main checkout" needle matches only the repo path (`repo(?![\w.-])`), not `…/worktrees/claude-config/<slug>`. Why it breaks: `judge3` runs after the merges. Every worktree that was branched from `origin/main` after the ticket merged holds A's implementation. A Claude writer can Read or Grep it, and a Codex writer can `cat` or `rg` it. No rule denies these reads and no needle flags them, so "never from any implementation" can fail with no trace. Fix: in `writeSuite()` and `triageFailures()`, take `others = otherWorktrees(repo)` (the `runB()` rule), and pass it to `claudeArgs({ …, others })` and to `leakNeedles({ …, others })` for both engines. Add a `judge3.test.mjs` case: a fake Codex writer whose `command_execution` reads `<other worktree>/apps/x.mjs` gives `leak.suspect`, and the Claude writer args hold `Read(/<other worktree>/**)`.

- [Correctness / bias rule] The name-guess check (decision "A name guess that A happens to match is dropped by a script", step 9 `nameGuesses()`) reads "each kept test that fails on a result … whose error line names a missing name". Evidence: a missing static import (the usual round 1 `shape` case) is a load failure of the whole file. Its failure item has the file path as its name and `error: 'test failed'` as its line, and the `does not provide an export named '<x>'` text is only in the `# ` comment lines: the real TAP fixture `apps/ab-test/test/judge.test.mjs:15-38`, `parseTap()` at `apps/ab-test/judge.mjs:187` (`beforeFirstTest: before && line === 'test failed'`), `classify()` at `judge.mjs:196-199` (reads `line` and `comments`). So for that case no kept test fails with that error line, and the rule never fires. Also, Node's ESM `Cannot find module '<x>'` names an absolute path in the result copy (`…/judge/v3/B-copy/apps/…/x.mjs`). Such a path never occurs in `plan.md`, so a test that imports a file which the plan names is always dropped. Why it breaks: the exact bias that the plan removes stays: B's static-import shape failures still count against B. Or a correct test of a planned file is dropped for every result. Either way the data is wrong. Fix: (a) read the missing name from the error line and the comment lines. (b) When the failure is a file-level load failure (`beforeFirstTest`), apply the check to every kept name of that file (they all leave together, as `name not in plan`). (c) Normalise the name before the check: for `Cannot find module`, cut the copy root to a repo path and check that path and its file name; for `<a>.<b> is not a function`, check the last identifier `<b>`. Add these as `judge3.test.mjs` cases, and use the real load-failure TAP shape (`SHAPE_TAP` of `judge.test.mjs`).

- [Internal contradiction] Two rules about suite file names cancel each other. Evidence: step 7 says `runSuites()` "first removes every `ab-v3-*.test.mjs` file that a stopped call left in `copy`; then checks that no suite path exists in `copy`, else gives `failed: name collision`". The suite files are always named `ab-v3-<engine>-<n>.test.mjs`, so after the removal the collision check can never fire. The Unit tests section asks for both "a suite file whose path already exists in a copy gives `failed: name collision` and the existing file is unchanged" and "a suite file left in `judge/v3/merge` by a stopped call is removed at the next `runSuites()`". Both describe a file with the same name pattern. Why it breaks: an implementer cannot make both tests pass, and a result's own tracked file with that name would be deleted with no trace. Fix: remove only untracked `ab-v3-<engine>-*.test.mjs` files. Every copy is a git work tree (`makeMergeCopy()` commits all files, `judge.mjs:415-417`; `makeResultCopy()` is a clone), so a leftover from a stopped call is untracked (`git ls-files --others`). A tracked file of that path is a collision, and the stage stops with `failed: name collision <path>`. Say this in the decision, in step 7 and in the two test cases.

### Non-blocking concerns

- [Wiring] The model values have no path from the CLI to the sessions. Evidence: step 14 adds `codex-model` and `codex-effort` to `judge3` OPTIONS. But `judge3({ dir, repo, env, variants, quota, codex, claude, realHome, deps })` (step 9) and `writeSuite({ … })` (step 6) take no `model`, `codexModel` or `effort`, and step 6 calls `claudeArgs({ model, … })`. Suggestion: add `codexModel`, `codexEffort` and `claudeModel` (default `defaultModel()`, the `run-b` rule) to `judge3()`, `writeSuite()` and `triageFailures()`, and pass them to `codexArgs({ mode: 'review', model, effort })` and `claudeArgs()`.
- [Source of plan.md] Step 9 does not say where `planText` comes from. The example says `runs/b-1/plan.md`, but #311 uses `b-2` (judge v2 plan line 31). Suggestion: say "`runs/b-<defaultJudgeRun(dir)>/plan.md`, the same text as `makeRequirements()`", and refuse when it is missing.
- [Hidden rule] `v3TestsExist()` checks only `judge/v3/claude/tests` and `judge/v3/codex/tests`. A stage that a crash stopped after the file write is renamed to `judge/v3/<engine>.try-<k>/` and keeps its `tests/`, so `variants` or `run-b` could start while written tests exist on disk. Suggestion: make it true when `judge/v3/` exists (simpler, and it also covers `.try-*`).
- [Residual bias] The triage sees only the tests that fail on A. A test that guesses an output text or a behaviour detail that the plan does not state, and that A happens to match, fails a correct variant with a `behaviour` class. The name-guess check does not catch it, and no session reviews it. Suggestion: in the docs (The judge v3), say that this residual bias exists, and add a report row "kept tests that A passes and at least 4 of 5 variants fail". The owner can then read them for the smoke ticket.
- [Contract shape] The success rule says "an `unjudged` count above 0", but `quality3` has `unjudged` only per suite (`suites.<engine>.unjudged`). Suggestion: say "the sum of `suites.*.unjudged`", or add a top-level `unjudged`.
- [Subset rerun] A `--variants A,B` call runs `nameGuesses()` over A and B only. A drop that came from a C variant's failure is lost, `keptId` changes, and C1 to C4 become stale. The plan accepts this, and its test checks it. Suggestion: in the docs, say that a subset call makes the other results stale, and that a full `judge3` call is needed before the report.
- [Clean-up scope] Step 7 removes `ab-v3-*` files. Limit the removal to the engine of the call (`ab-v3-<engine>-*`), so one suite's call never touches the other suite's files.

### Edge cases the plan should address

- Test names that change per run (a template string with a temp path, a time or a random value). The kept name from the merge run is then "missing" on every result and counts as a fail for every variant but not for A. Add to the writer prompt: test names are fixed string literals. Optionally, a script check fails the answer when a `test(` or `it(` name is a template literal with `${`.
- A plan that adds a new app folder whose `test/` folder is not in the base. Every `folder` then fails the folder rule, and the stage fails with `bad answer`. The prompt should tell the writer to use an existing `test/` folder (for example the root `test/`) and import the new path relatively.
- A load failure on a result whose message names a missing module that the plan names, but whose absolute path differs (see blocking item 2). The test must stay kept, and the variant must fail it.
- Two `judge3` calls with different `--variants` lists one after the other: the second call must not keep a `kept.json` drop that came from a result it did not run, or the docs must say that it does not (see the subset concern).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (main: `makeMergeCopy()` judge.mjs:400, `runHidden()` :112, `parseTap()` :153, `classify()`/`SHAPE_PATTERNS` :20/:196, `defaultJudgeRun()` :430, `DENY()`/`claudeArgs()` side-b.mjs:51/:92, `TEST_PATH`/`STRIP`/`isStripped()` sandbox.mjs:32/:56/:59, `BLIND_EXCLUDES` metrics.mjs:149, `writeSideA()` side-a.mjs:387; judge v2 and plan 1 names match their plan text)
- [x] Reference implementation mirrored, deviations justified (`judgeFolder()` not called, `extractTree()` moved out)
- [x] Breaking changes for changed symbols listed (consumer search done: `makeMergeCopy`, `runB`, `writeSideA`; judge v2 symbols from its plan text)
- [x] Wiring & registration matches the code (declared, exported, imported, registered), except the model options (non-blocking)
- [x] Scope stays inside the goal; no open decision is taken silently (TDD variant D left out; the build or judge-run timing is recorded as a decision)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no HTTP API); command errors are covered in `ab-command.test.mjs`
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38`; no deny rule matches). Lane R1 size of 26 files is correct (lane-check.mjs:77 leaves out `changelog.d/`)

```
Update the plan at .plans/20261218-135732-ab-judge-v3-acceptance-tests.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give the writer and triage sessions the other worktrees of the main checkout. In writeSuite() and triageFailures(), take others = otherWorktrees(repo) and pass it to claudeArgs({ ..., others }) and to leakNeedles({ ..., others }) for both engines (the runB() rule). Add a judge3.test.mjs case: a fake Codex writer that reads <other worktree>/apps/x.mjs gives leak.suspect, and the Claude writer args hold Read(/<other worktree>/**). (evidence: apps/ab-test/side-b.mjs:142, :186, :252; apps/ab-test/metrics.mjs:103-112)
2. Make the name-guess check match the real TAP output. Read the missing name from the error line and the comment lines. For a file-level load failure (beforeFirstTest), apply the check to every kept name of that file (they leave together as "name not in plan"). Normalise the name first: for "Cannot find module", cut the copy root to a repo path and check that path and its file name; for "<a>.<b> is not a function", check <b>. Add cases with the real load-failure TAP shape (SHAPE_TAP) and with an absolute module path whose repo path is in plan.md (the test stays kept). (evidence: apps/ab-test/test/judge.test.mjs:15-38; apps/ab-test/judge.mjs:187, :196-199)
3. Resolve the contradiction between the leftover removal and the collision check in runSuites(). Remove only untracked ab-v3-<engine>-*.test.mjs files (git ls-files --others in the copy). A tracked file at a suite path is a collision: failed: name collision <path>, and the file is unchanged. Update the decision "The writer answers in JSON", the decision "One suite per engine", step 7 and the 2 unit test cases. (evidence: plan step 7 and the "kept set and the scores" test bullet; apps/ab-test/judge.mjs:415-417)

SHOULD FIX:
1. Add codexModel, codexEffort and claudeModel (default defaultModel()) to judge3(), writeSuite() and triageFailures(), and pass them to codexArgs({ mode: 'review', ... }) and claudeArgs(). (evidence: plan steps 6, 9 and 14)
2. Name the source of planText in step 9: runs/b-<defaultJudgeRun(dir)>/plan.md, the same text as makeRequirements(); refuse when it is missing. (evidence: judge v2 plan line 31, b-2 for #311)
3. Make v3TestsExist(dir) true when judge/v3/ exists, so a judge/v3/<engine>.try-<k>/tests folder also blocks variants and run-b. (evidence: plan decision "The tests stay hidden", step 4a)
4. Say in the success rule which unjudged count is meant (the sum of quality3.suites.*.unjudged), or add a top-level unjudged to the quality3 contract. (evidence: plan Contracts, quality3)
5. In docs/ab-test.md (The judge v3), say that a subset --variants call makes the other results stale and that a full judge3 call is needed before the report. Also name the residual bias: a kept test that A passes and a correct variant fails on an unstated output text is not triaged.
6. Limit the leftover removal in runSuites() to the engine of the call (ab-v3-<engine>-*).

ADD THESE EDGE CASES:
- Test names that change per run (a template string with a path, a time or a random value): the writer prompt requires fixed string literal names; optionally, a script check fails the answer on a template literal name.
- A plan that adds a new folder whose test/ folder is not in the base: the prompt tells the writer to use an existing test/ folder and import the new path relatively.
- Two judge3 calls with different --variants lists: the docs say how the kept set and the drops of the first call relate to the second call.

Do not change anything the validation did not flag.
```
