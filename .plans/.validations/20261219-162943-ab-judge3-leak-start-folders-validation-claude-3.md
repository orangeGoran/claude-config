**Validation round:** 3

## Plan validation: 20261219-162943-ab-judge3-leak-start-folders.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: mainly the new Part 2 (wording). Part 1 (leak scan, refreshV3Leak) was accepted in rounds 1 and 2; I checked only how the Part 2 wording stage fits into it.

### Blocking issues

- [Edge cases / wrong data] One counted `wording-only` verdict drops the test for every result, even when another result fails the same test for a real reason. — Plan "Decisions taken", Part 2, 4th bullet ("A counted `wording-only` moves the test from the kept set to the dropped list of every result"); Step 10 ("move each counted `wording-only` test from `kept` to `dropped`"). In `failures.json` each item is one (result, test) pair, so one test can get `wording-only` for r1 and `real` or `unsure` for r2. Code: `scoreResult()` (apps/ab-test/judge3.mjs:598-610) counts a dropped test in no rate. — Why it breaks: say C3 rewords the rule and C1 deletes it. Then C1's real failure leaves the rate, and C1 gets a better score than it earned. The plan's own reason ("a test that a meaning-keeping rewording fails checks wording for everyone") does not cover a result that does not have the rule at all. — Fix: drop a test only when every collected item of that test (every result that fails it) is a counted `wording-only`. When one item is `real` or `unsure`, keep the test and print it (for example `wording <suite>: <file> › <name> kept (r2 real)`). Add a test: r1 has `wording-only` with the right quotes, r2 has `real` for the same test. Expected: the test stays kept and both results fail it.

- [Blind rule / Reference implementation] `results/r<k>/` copies the whole result copy with only `.git` and `node_modules` left out. The blind excludes and the stripped agent files are not left out, and the stated reason for this deviation is wrong. — Step 10 (`cpSync(…, { recursive: true, filter })` that skips `.git` and `node_modules`); Reference implementation, Deviations, 4th bullet ("a result commit lives only in its run tree, and its copy is removed right after its suite run"). Code: the triage builds `code/` with `extractTree({ …, excludes: [...BLIND_EXCLUDES, ...submodule paths] })` (apps/ab-test/judge3.mjs:457). `extractTree()` also removes `STRIP` (apps/ab-test/judge2.mjs:198-209). `BLIND_EXCLUDES = ['.plans', 'changelog.d']` (apps/ab-test/metrics.mjs:559). `makeResultCopy()` clones `runs/<run>/tree` and checks out the agent config again from `origin/main` (apps/ab-test/judge.mjs:81-88). The writer test proves that `base/` has no `.plans/`, `CLAUDE.md` or `.claude/settings.json` (apps/ab-test/test/judge3.test.mjs:130). — Why it breaks: a pipeline result commit holds `.plans/done/<plan>.md` and a `changelog.d/` entry, and a plain-session result does not. So the wording judge can tell the variant kind, which breaks "no variant name reaches a judge". Also, the run tree still exists (`makeResultCopy()` clones it), so "the result commit lives only in its run tree" is no reason to copy a working copy. — Fix: build `results/r<k>/` with `extractTree({ repo: path.join(res.runDir, 'tree'), commit: res.resultCommit, into, run, excludes })`, the triage pattern. That needs no scratch folder and no copy step in the result loop, and a reuse can extract again. If you keep the copy, the filter must also skip `BLIND_EXCLUDES`, `STRIP` and the submodule paths. Name the deviation correctly in either case. In the reworded-result test, assert that the wording call's `seen` has no `results/r1/.plans/`, `results/r1/changelog.d/`, `results/r1/CLAUDE.md` or `results/r1/.claude/`, and no `JUDGE_NEEDLE`, `runs/` or `b-1` in a key or a text (the check at judge3.test.mjs:136).

- [Owner rule / Edge cases] The wording check does not respect the owner's exception: "code identifiers, file names, commands and labels that the plan names exactly may still be checked exactly". — Step 8 lists the content of `wordingPrompt()` (layout, 2 verdicts, quotes, no style notes, JSON). Step 6 gives the triage `wording-only` paragraph. Neither says that a change to a name, file name, command, option, label or text that the plan quotes exactly is a real failure. `checkWording()` checks only that the 3 quotes exist (Step 8, Decisions Part 2, 4th bullet). The writer prompt still says `Do not test a wording that the plan does not quote.` (judge3.mjs:42; the plan keeps it), so a test of quoted text is allowed. — Why it breaks: suppose a result renames a CLI label that the plan names in backticks (`wording drops:` → `Wording drops:`). A judge that answers `wording-only` with 3 real quotes drops a real failure for every result. — Fix: (1) In `wordingPrompt()` and in the triage `wording-only` paragraph, add one rule: when the test checks a name, file name, command, option, label or text that the plan quotes exactly, the verdict is `real` (triage: `a-defect` or `bad-test`). (2) In `checkWording()` (and the `wording-only` branch of `checkEvidence()`), give `unsure` when a backticked token of `planQuote` with no space in it also occurs in `testQuote`. A test of an exact name cannot be wording-only. (3) Add a test: a backticked label in the plan, the test checks it, the result changed it, and the fake answer is `wording-only` with the right quotes. Expected: `unsure`, and the test stays kept.

### Non-blocking concerns

- [Edge cases] It is not defined what "a result fails a kept test" means for collecting the failures. — Step 10 says "a kept non-`aDefect` test that is not `<load>`". But `passesUnit()` (judge3.mjs:576-580) also counts as fails a named test in a file that did not load, a SKIP or TODO name, and a name missing from a loaded file. None of these is a wording failure, and they have no failure `line`. — Suggestion: collect only an entry of `it.failures` with that name, in a judged and loaded file, whose `classify(f)` is not `shape`. Say this in Step 10 and add a test (a result file that does not load → no wording item).

- [Reuse / wrong data] The reuse of a done wording stage keys on `merge`, `suiteHash` and `failuresHash` only. Step 9 does not say how the verdicts are checked again on reuse (no temp folder exists then). — `triageFailures()` runs `checkEvidence()` again on reuse (judge3.mjs:448-449, `verdictsOf(oldAnswer)`). A new run of a variant (`c3-2`, another commit) with the same failure lines gives the same `failuresHash`. — Suggestion: write the result commits into the wording `metrics.json` (`results: [{ label, commit }]`, never into `failures.json`) and reuse only when they match. On reuse, run `checkWording()` again on the old `answer.json` against the current result files (extract them again, as in the fix above).

- [Owner check in the runbook] The `r<k>` → variant mapping is not recorded anywhere. Runbook step 5 asks the owner to check each `wording only` entry "with its `result r<k>:` quote", but `kept.json` `why` holds only `r<k>`. — Suggestion: write `results: [{ label: 'r1', variant: 'B', commit }]` into the wording `metrics.json` (the stage folder, which the judge never reads), and say so in the docs step.

- [Breaking changes] `apps/ab-test/test/engines.test.mjs:26` asserts the `SCHEMAS` keys as exactly the 7 names. `SCHEMAS.wording` breaks this test. Step 18 names only the `listStages()` expectation and the dropped-row label as changed expectations. — Add the `SCHEMAS` key list to Step 18 and to Breaking changes.

- [Wiring] The fake codex picks its kind from the schema file basename (apps/ab-test/test/ab-helpers.mjs:476-477). So the codex kind is already `wording`, and the `resultQuote` key check is only needed in the fake claude (line 421). The fake codex still needs `'wording'` in the two kind lists (lines 483 and 517). — Name both lines in Step 17.

- [Flow clarity] Step 10 does not say that a failed or stopped wording stage also writes no `kept.json`. — Today `kept.json` is written after `nameGuesses()` (judge3.mjs:838-839). The wording stage goes between those lines, so the return comes first. Say "no `kept.json` and no `quality3`", so that an implementer does not write `kept.json` first and leave every old `quality3` `v3 stale`.

- [Cost] After the rerun, `cost.json` and the report cost line count the old stages too: `writeCost()` adds every `.try-<k>` stage to the totals (judge3.mjs:647-663), and the report shows the totals (report2.mjs:536). So each ticket's "Judge v3 cost" about doubles. The runbook says the old tokens "stay in `cost.json` as tries", but not that the report line includes them. — Say this in Runbook step 6 and in the docs step, or decide (and write down) that the report shows the non-try sum.

- [Test strength] The meaning-based test case says "no wording call runs". With the default fake codex suite (`a is a number`, `a is 2`, ab-helpers.mjs:396-397), B can still fail a codex kept test and start a codex-suite wording call. — Limit the assertion to the claude suite (`suites.claude.wording` is `null`, no wording call with the claude suite's `failures.json`), or use an empty codex suite (`codexOnly`-style control).

- [Runbook] Step 3 says "with the same `--codex-model` and `--model` as the first judge3 calls". The options are real (apps/ab-test/ab.mjs:82). But the runbook does not say where the first values are, and `--codex-effort` is missing. — Name the source (the `models` field of the old writer `metrics.json`, now in `.try-<k>`) and add `--codex-effort`.

- [Steps] Steps 9, 10 and 15 each take clearly more than 2–5 minutes. — Split Step 10 into: the result-file source, the wording collection and call, the drops, and the kept.json records.

- [Not verified] The #290 facts (C3 rate 0.81, the 5 failures, the cost figures 665,107 / 456,955 tokens, the 6 tickets with `judge/v3`) are below `~/.cache/claude-ab-test`, outside the repo. I did not read them. The runbook rerun is the real check.

### Edge cases the plan should address

- One test fails on two results, with `wording-only` for one and `real` or `unsure` for the other. The test must stay kept (blocking item 1).
- A result fails a kept test whose file did not load on that result, or a test that is skipped or missing. Such a test is not a wording item.
- A result whose suite run failed (`resultRunsOf[v]` is missing, judge3.mjs:818) has no wording items and no `r<k>` label.
- A test of an exact name or label that the plan quotes, and a result that changed it. The result must be `real` or `unsure`, never a drop.
- The same `failuresHash` after a variant ran again with a new commit. The reuse must not keep a drop that the new result files do not prove.
- A wording stage that stops on quota after the result loop. The old `kept.json` and the old `quality3` stay together (no `v3 stale`). The second call reuses the done stages.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`writerPrompt`, `triagePrompt`, `checkEvidence`, `keptSet`, `nameGuesses`, `keptIdOf`, `scoreResult`, `writeCost`, `freshStage`/`moveToTry`, `makeResultCopy`, `resultRuns`, `SCHEMAS`, `checkShape`, `checkCoverage`, `V3_DROP_REASONS`, the fake kinds; the parent item 12 names this plan)
- [ ] Reference implementation mirrored, deviations justified (the `results/` deviation has a wrong reason and drops the blind excludes)
- [ ] Breaking changes for changed symbols listed (consumer search done; `engines.test.mjs:26` is missing)
- [x] Wiring & registration matches the code (declared, exported, imported, registered); the fake codex kind lines need a note
- [x] Scope stays inside the goal; no open decision is taken silently (the parent item 12 has Part 2)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API; CLI cases cover success, bad answer, stop and reuse)
- [x] Restart after dashboard changes respected (nothing below apps/dashboard/)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(node .claude/scripts/changelog-validate.mjs*)` in .claude/settings.json:38 and :51; check-slot also in RUN_EXTRA_ALLOW; no deny rule matches)

```
Update the plan at .plans/20261219-162943-ab-judge3-leak-start-folders.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Drop a kept test as `wording only` only when every collected wording item of that test (every result that fails it) is a counted `wording-only`; when one item is `real` or `unsure`, keep the test and print why. Change the Part 2 decision bullet and Step 10, and add a test: r1 `wording-only` with the right quotes, r2 `real` for the same test → the test stays kept and both fail it. (evidence: plan Decisions Part 2 bullet 4 and Step 10; apps/ab-test/judge3.mjs:598-610 scoreResult() leaves dropped tests out of the rate)
2. Build `results/r<k>/` with extractTree({ repo: <runDir>/tree, commit: resultCommit, into, run, excludes: [...BLIND_EXCLUDES, ...submodule paths] }), the triage pattern, so `.plans/`, `changelog.d/` and the stripped agent files never reach the wording judge. Drop the scratch folder and the cpSync step, or, if you keep the copy, also skip BLIND_EXCLUDES, STRIP and the submodule paths. Fix the deviation text (the run tree still exists). Add asserts that the wording call's `seen` has no `results/r1/.plans/`, `changelog.d/`, `CLAUDE.md` or `.claude/`, and no JUDGE_NEEDLE, `runs/` or `b-1`. (evidence: apps/ab-test/judge3.mjs:457; apps/ab-test/judge2.mjs:198-209; apps/ab-test/metrics.mjs:559; apps/ab-test/judge.mjs:81-88; apps/ab-test/test/judge3.test.mjs:130,136)
3. Respect the owner exception for exact names: in wordingPrompt() and in the triage `wording-only` paragraph, state that a test of a name, file name, command, option, label or text that the plan quotes exactly is `real` (triage: `a-defect` or `bad-test`), never `wording-only`. In checkWording() and in the `wording-only` branch of checkEvidence(), give `unsure` when a backticked token of planQuote with no space also occurs in testQuote. Add a test: the plan quotes a label, the result changed it, the answer is `wording-only` → `unsure`, the test stays kept. (evidence: plan Step 6, Step 8; apps/ab-test/judge3.mjs:42)

SHOULD FIX:
1. Define the collected failures in Step 10: only an `it.failures` entry with that name in a judged, loaded file, whose classify() is not `shape`; not a name of a file that did not load, not a SKIP/TODO name, not a missing name. Add a test. (evidence: apps/ab-test/judge3.mjs:576-580)
2. Record the result commits in the wording metrics.json (`results: [{ label, variant, commit }]`, never in failures.json); reuse a done wording stage only when they match; on reuse, run checkWording() again on the old answer against the current result files. (evidence: apps/ab-test/judge3.mjs:448-449, the triage re-checks on reuse)
3. Name the label → variant mapping (the metrics.json field above) in the docs step and in Runbook step 5, so the owner can check each `result r<k>:` drop.
4. Add the SCHEMAS key list assertion to Step 18 and to Breaking changes. (evidence: apps/ab-test/test/engines.test.mjs:26)
5. In Step 17, name the fake codex lines that need `wording` (the kind lists at apps/ab-test/test/ab-helpers.mjs:483 and :517). The codex kind already comes from the schema basename (:476-477); the `resultQuote` check is for the fake claude (:421).
6. In Step 10, say that a failed or stopped wording stage writes no kept.json and no quality3 (it returns before apps/ab-test/judge3.mjs:838-839).
7. In Runbook step 6 and the docs step, say that the report's Judge v3 cost line includes the `.try-<k>` stages, so it about doubles after the rerun (evidence: apps/ab-test/judge3.mjs:647-663; apps/ab-test/report2.mjs:536).
8. Limit the "no wording call runs" assertion of the meaning-based test to the claude suite, or use an empty codex suite. (evidence: apps/ab-test/test/ab-helpers.mjs:396-397)
9. Runbook step 3: name where the first --model / --codex-model values are (the old writer metrics.json `models`, now in `.try-<k>`), and add --codex-effort. (evidence: apps/ab-test/ab.mjs:82)
10. Split Steps 9, 10 and 15 into steps of 2-5 minutes.

ADD THESE EDGE CASES:
- One test: `wording-only` for one result, `real` or `unsure` for another → stays kept.
- A kept test in a file that did not load on a result, or a skipped or missing name → not a wording item.
- A result whose suite run failed → no wording item, no label.
- A test of an exact name or label that the plan quotes, changed by a result → never dropped.
- The same failuresHash after a variant ran again with a new commit → no stale drop.
- A wording stage stops on quota → the old kept.json and quality3 stay together; the second call reuses the done stages.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
