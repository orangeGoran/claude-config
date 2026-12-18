**Validation round:** 1

## Plan validation: 20261218-135732-ab-judge-v3-acceptance-tests.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan follows the judge v2 plan closely. Its names match the text of plan 1 and the judge v2 plan, and the facts it gives about `main` are correct. There are 2 blocking gaps. First, the folder check of the writer answer can never fail, because `TEST_PATH` matches every `*.test.mjs` name. Second, the plan runs a leak scan on the writer and triage sessions but never says what a suspected leak does to the scores. There are also some smaller gaps in the scoring rules (the `<load>` items, name guesses that A happens to match, and 3 different statements of the v3 success-rule mode).

### Blocking issues

- [Discrepancy / Tests] The folder rule "`folder` must be a folder of the base whose path matches `TEST_PATH` with the file name added" can never fail. `TEST_PATH` is `/(^|\/)test\/|\.test\.mjs$|\.selftest\.mjs$/` (apps/ab-test/sandbox.mjs:32), and the harness always adds the name `ab-v3-<engine>-<n>.test.mjs`. So every folder matches, `apps/ab-test` included. The unit test of step 6 / Tests ("a folder that does not match `TEST_PATH` give[s] `failed: bad answer`") cannot be built, and the check does not limit where the files go. — plan lines 39, 145, 163; sandbox.mjs:32. — Why it breaks: a check and its test that cannot fail. — Fix: test the folder itself, for example `TEST_PATH.test(folder + '/')` (the folder is a `test/` folder or lies below one), or state the real rule (it must exist in `base/` and be a `test/` folder), and keep the negative test case with a folder such as `apps/ab-test`.
- [Edge cases / Contracts] The plan gives every writer and triage session a leak scan (decision "The tests stay hidden", step 6 `leak` in `metrics.json`). It never says what a suspected leak does. `quality3`, `kept.json`, the report rows and `successRule()` do not read it. A Codex session runs `-s read-only` and can still read any file. The judge v2 plan says so ("Codex can still read files outside its tree (no read deny exists)", .plans/20261218-123657-ab-variants-judge-v2-benchmark.md:34). So a Codex writer can read `runs/b-1/tree`, `runs/c*-*/tree` or the main checkout (A's merged code), and its suite still counts for every variant. This breaks the owner's "never from any implementation" with no visible sign. — plan lines 48, 145; judge v2 plan line 34 (judge v2 defines the effect: "marks the variant `leak suspected` … does not count in the success rule"). — Fix: define the effect. A writer or triage stage with `leak.suspect` marks its suite `leak suspected` (`quality3.suites.<engine>.leak`, a `leak` field in `kept.json`), the report shows it in the v3 rows, and in v3 mode that ticket does not count in the v3 term (reason `v3 leak suspected`). Add a unit test with a fake Codex writer whose `command_execution` reads `../runs/b-1/tree/x`, or reads the sandbox path.

### Non-blocking concerns

- [Edge cases / wrong data] A `<load>` item that the triage marks `a-defect` goes into the kept set as the name `<load>`. A result whose file loads never prints a test named `<load>`, so "a kept name that is missing in a result's TAP output counts as a fail" fails every variant on it, even a variant that passes every test of the file. The real tests of that file never count. — plan lines 41, 46. — Suggestion: for a `<load>` a-defect, score the file per result as "loads and has no failure" (one pass or one fail), or keep the file's test names from the base run or a result run. Add a unit case.
- [Goal coverage] The triage only looks at failures on the merge commit. A writer that guesses a name the plan does not give, and that A happens to use, passes on A. That test is kept, and it fails a correct variant. This is the same `shape` bias that the Goal wants to remove. — plan lines 12, 46. — Suggestion: add a cheap script check with no session. For each kept test that fails on a result with a `shape` class (`classify()` / `SHAPE_PATTERNS`, apps/ab-test/judge.mjs:20, :196), find the missing name in the error line. When that name occurs neither in `plan.md` nor in `base/`, drop the test for every result as `bad-test: name not in plan`.
- [Reference implementation] `judgeFolder()` of judge v2 always writes `change.patch` and puts the tree in `code/` (judge v2 plan step 17, line 175). The writer folder must hold `base/`. Step 6 and the Deviations say "if `judgeFolder()` always writes a patch" and do not name the rename. — Suggestion: drop the "if", and say that `judge3.mjs` renames `code/` to `base/` and removes `change.patch` (and `requirements.json` in the triage folder), or that `judgeFolder()` gets a `codeName` field.
- [Edge cases / isolation] The plan does not say where the Codex home of a writer or triage lives. `makeCodexHome(dir, realHome)` makes `<dir>/codex-home/` (judge v2 step 6). Called with the temp folder, it breaks the isolation test ("only `plan.md`, `requirements.json` and `base/`"). Also, its rollouts (the tokens) are lost when the temp folder is removed. — Suggestion: put it in the stage folder (`judge/v3/<engine>/codex-home`, `judge/v3/<suite>-triage/codex-home`), as judge v2 uses `judge/v2/codex-home`. Read `codexRolloutUsage()` before the cleanup.
- [Discrepancy] The v3 mode of the success rule is stated in 3 different ways. Example step 7: "when every counted ticket has a v3 result". The decision: "when at least one ticket has `quality3`", and a ticket with no `quality3` does not count. Breaking changes: "replaced on tickets with a v3 result on both sides". — plan lines 21, 50, 135. — Suggestion: keep the decision's rule and change the other 2 lines to match. Also say what happens with `quality3.rate` null (0 kept tests): leave that ticket out of the median with a note, as judge v2 does for a 0 denominator.
- [Consistency sweep] `writeSideA()` keeps only `quality` today (apps/ab-test/side-a.mjs:403), and judge v2 adds `quality2`. A `side-a` call after `judge3` drops `quality3` of A, and then every ticket stops counting in v3 mode. — Suggestion: `writeSideA()` also keeps `quality3`, with a case in `side-a.test.mjs`. Add side-a.mjs and its test to Affected files.
- [Scope / owner decision] The decision says "nothing is launched before the A/B benchmark ends". But `- **Waits for**: … judge v2 … merged` lets the dashboard start the build run when judge v2 merges, and that is when the benchmark starts. The build then uses Claude quota during the benchmark, and it changes `variants.mjs`, `judge2.mjs` and `report2.mjs` in the main checkout between benchmark tickets. — plan lines 7, 35, 199. — Suggestion: state that "launched" means the `judge3` runs only, and that the build may run during the benchmark. Or ask the owner, if the build must wait too.
- [Evidence strength] A `bad-test` verdict counts when `planQuote` is any line that occurs in `plan.md`, so a weak triage can drop any test that A fails (the plan title is enough). Also, "dropping an `unsure` test is the safe side for the variants" is only half true: dropping a test that A fails and a variant passes helps A. — plan lines 43, 45. — Suggestion: also ask for `testQuote` (a line that must occur in the failing test file), and have the report show, per result, its pass count on the dropped tests.
- [Test assertion] The isolation test says "`base/` holds no hidden test path of `ticket.json`". But `hidden` holds the test files that the PR added or changed (docs/ab-test.md:49), and a changed file keeps its old version in the base. That is correct, it is not a leak, and the writer needs it. The decision also says "the merged tests are not in it". — plan lines 37, 161. — Suggestion: assert that `base/` holds no merge-commit text of a hidden file (compare with `git show <merge>:<path>`), not that the path is absent.
- [Leak needles] `leakNeedles({ repo, pr, sandbox, tree })` has no `own` or `ownDir`. The sandbox needle's default is `runs/<own>` (judge v2 line 53), so with no `own` it becomes `runs/undefined`. — Suggestion: give `ownDir` the stage folder (`judge/v3/<engine>`), or say that every sandbox path is a hit for these sessions.
- [Estimate] The header says "R1 size: 20 files". The Affected files list has 21 entries (counted by hand, from `judge3.mjs` to the changelog file). — Suggestion: correct the count, or run `node .claude/scripts/lane-check.mjs plan <plan>`.
- [Discrepancy] `suiteHash` is "sha256 of the test file texts" in the decision (line 51) and "sha256 of the file paths and texts" in step 6 (line 145). — Suggestion: use one rule (paths and texts).
- [CLI parity] `judge2` takes `--variants A,B,<winner>` (judge v2 runbook line 6). `judge3 --variants` takes "a comma list of `B` and `C1` to `C4`". — Suggestion: also accept `A` (it is always added) so the same list works for both commands.

### Edge cases the plan should address

- A writer answer that marks every requirement `untestable` (0 files) — the suite is empty and `rate` is null; say how the stage and the report show it.
- A crash between the suite copy and its removal in `runSuites()` — the reused `judge/v3/merge` (`.ab-merge` mark) keeps stale suite files; remove them in `finally` and at the start of the next call.
- A base run file that is unjudged (time cap) — each of its tests becomes `new` with no evidence; mark them `kind: unknown`, or keep the file unjudged.
- A flaky test that passes on the merge run and fails on a result — one run per result; note it in the docs, or run a failing kept file once more.
- The triage answer for a `<load>` item: `file` and `codeQuote` may name the test file itself; say which file `codeQuote` checks against.
- 3 tickets at the same time: 6 writers and up to 6 triages run in parallel against the quota guard; the runbook limit of 3 is stated, and the quota stop gives exit 3 — fine. Say that the writers of a ticket that stops on quota are reused on the next call.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (main: `makeMergeCopy`, `runHidden`, `parseTap`, `DENY`, `claudeArgs`, `TEST_PATH`, `STRIP`, `isStripped`, `BLIND_EXCLUDES`, `defaultJudgeRun`; judge v2 and plan 1 names checked against their plan text)
- [ ] Reference implementation mirrored, deviations justified (the `judgeFolder()` `code/` → `base/` rename is not stated)
- [x] Breaking changes for changed symbols listed (consumer search done: `makeMergeCopy` only in `judge()`; `parseTap` consumers unchanged)
- [x] Wiring & registration matches the code (OPTIONS/USAGE in ab.mjs:57; SCHEMAS in engines.mjs of judge v2)
- [ ] Scope stays inside the goal; no open decision is taken silently (the Waits-for line against "nothing is launched before the benchmark ends")
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API; CLI exit 0 / 2 cases are listed)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, .claude/settings.json:38; no deny rule matches)

```
Update the plan at .plans/20261218-135732-ab-judge-v3-acceptance-tests.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the folder rule "matches TEST_PATH with the file name added" with a check that can fail. TEST_PATH (apps/ab-test/sandbox.mjs:32) matches every *.test.mjs name, so the check is always true. Use for example TEST_PATH.test(folder + '/') (the folder is a test/ folder or lies below one), plus "exists in base/". Keep the unit case "a folder that is not a test folder (apps/ab-test) gives failed: bad answer". (evidence: plan lines 39, 145, 163; sandbox.mjs:32)
2. Define what a suspected leak in a writer or triage stage does. Mark the suite "leak suspected" (quality3.suites.<engine>.leak, kept.json), show it in the v3 report rows, and do not count that ticket in the v3 term of successRule() (reason "v3 leak suspected"), as judge v2 does for its stages. Add a unit case with a fake Codex writer that reads a run folder of the sandbox. (evidence: plan lines 48, 145; judge v2 plan line 34, "Codex can still read files outside its tree")

SHOULD FIX:
1. Score a <load> a-defect item per file ("the file loads and has no failure"), or take its test names from the base or a result run. Today the name <load> never occurs in a result's TAP, so it fails every variant. (evidence: plan lines 41, 46)
2. Add a script check for kept tests that fail on a result with a shape class (classify(), SHAPE_PATTERNS of apps/ab-test/judge.mjs:20 and :196). When the missing name is neither in plan.md nor in base/, drop the test for every result as "bad-test: name not in plan". (evidence: plan lines 12, 46)
3. State that judge3.mjs renames code/ to base/ in the output of judgeFolder() and removes change.patch (judge v2 step 17 always writes both), and drop the "if" in Deviations. (evidence: plan line 93; judge v2 plan line 175)
4. Name the Codex home folder of each writer and triage stage outside its temp cwd (judge/v3/<engine>/codex-home, judge/v3/<suite>-triage/codex-home), and read codexRolloutUsage() before the cleanup. (evidence: plan lines 145, 147)
5. Make Example step 7 and Breaking changes say the same v3-mode rule as the decision (v3 mode when any ticket has quality3; a ticket with no quality3 on A or the variant does not count). Say that a ticket with quality3.rate null is left out of the median with a note. (evidence: plan lines 21, 50, 135)
6. Make writeSideA() keep quality3 (apps/ab-test/side-a.mjs:403 keeps only quality), add a side-a.test.mjs case, and list both files in Affected files.
7. Say that "nothing is launched before the A/B benchmark ends" means the judge3 runs only, or align the Waits-for line with it. (evidence: plan lines 7, 35, 199)
8. Ask the triage for a testQuote that must occur in the failing test file for a bad-test verdict. Have the report show, per result, its pass count on the dropped tests. (evidence: plan lines 43, 45)
9. In the isolation test, assert that base/ holds no merge-commit text of a hidden file, not that no hidden path exists. A changed test keeps its old version in the base (docs/ab-test.md:49). (evidence: plan lines 37, 161)
10. Pass ownDir (the stage folder) to leakNeedles() for the writer and triage sessions, or say that every sandbox path is a hit. (evidence: plan line 48; judge v2 plan line 53)
11. Correct "R1 size: 20 files" (Affected files lists 21). (evidence: plan lines 8, 97-117)
12. Use one suiteHash rule (paths and texts). (evidence: plan lines 51, 145)
13. Let judge3 --variants also accept A, as judge2 --variants A,B,<winner> does. (evidence: plan line 153; judge v2 plan line 193)

ADD THESE EDGE CASES:
- A writer answer with 0 files (every requirement untestable): an empty suite and rate null.
- A crash between the suite copy and its removal: remove stale suite files from judge/v3/merge and judge/v3/base in finally and at the next start.
- A base-run file that is unjudged: its tests get no new/regression evidence.
- A flaky kept test (passes on merge, fails on a result): one run only; document it, or run the failing file once more.
- Which file the codeQuote of a <load> triage item is checked against.
- A ticket whose judge3 stops on quota: the done writers are reused on the next call.

Do not change anything the validation did not flag.
```
