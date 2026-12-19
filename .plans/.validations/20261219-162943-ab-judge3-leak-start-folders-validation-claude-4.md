**Validation round:** 4

## Plan validation: 20261219-162943-ab-judge3-leak-start-folders.md

**Verdict:** APPROVE WITH CHANGES

The round 3 edits mostly match the code. `runs[v].runDir` exists: `resultRuns()` gives `{ runName, runDir, resultCommit }` (apps/ab-test/judge2.mjs:321-328). `makeResultCopy()` clones `runs/<run>/tree` (apps/ab-test/judge.mjs:82). `extractTree({ repo, commit, into, run, excludes })` matches (judge2.mjs:198) and strips `CLAUDE.md` and STRIP. `BLIND_EXCLUDES` is `['.plans', 'changelog.d']` (metrics.mjs:559). `classify()` is already imported (judge3.mjs:14). `keptIdOf()` hashes only the kept and dropped lists and the suite hashes (judge3.mjs:627-632). The fake kind lists are at ab-helpers.mjs:421, 427, 477, 483 and 517. `checkCoverage()` kinds are at engines.mjs:305-306. The allow rules exist for `check-slot.mjs` (settings.json:38) and `changelog-validate.mjs` (settings.json:51).

I found two blocking issues. The first one is in the drop rule of Step 12. The second one is in the start folders of the wording check.

### Blocking issues

- [Discrepancy / wrong data] Step 12 does not use the drop rule of the decision. The decision (plan line 52) says: "A test leaves the kept set only when every result that fails it has a counted `wording-only` item." Step 12 (plan line 150) says: "A test whose every collected failure has a counted `wording-only` verdict moves from `kept` to `dropped`". These are two different rules. The collected set leaves out shape failures (`classify()` = `shape`), load failures, missing names and SKIP or TODO names (plan lines 52 and 149). But `scoreResult()`/`passesUnit()` count all of these as fails (judge3.mjs:576-580 and 598-608). Example: C1 fails kept test X with `TypeError: x is not a function` on a name that the plan names, so nameGuesses() keeps it (judge3.mjs:565). That is a real failure, and its class is `shape`, so it is not collected. B fails X only by wording, and its item counts. Under Step 12, X is dropped for every result, and C1's real failure is hidden. This is the defect that round 3 F1 fixed in the decision, and it comes back through the step text. — Evidence: plan lines 52, 149 and 150; judge3.mjs:576-580 and 590-610. — Why it breaks: it gives wrong rates (a real fail of one variant is removed from the score). — Fix: in Step 12, compute "fails" with passesUnit() on each scored result (`resultRunsOf[v]`, judged file). A test is dropped only when each result that fails it has a collected failure with a counted `wording-only` item. A fail that is not collected (shape, load, missing, SKIP or TODO) keeps the test. Add a test: B rewords (counted `wording-only`), C1 fails the same test with a shape error or by a missing name, and the test stays kept.

- [Edge case / leak false hit, the defect class of #405] The start folders of the Codex wording check are `tests/` and `results/` (plan lines 42 and 139). The repo-like trees are `results/r<k>/`, one level lower. The #405 evidence shows that Codex works from the repo-like subfolder (`…/ab-v3-QMnYxP/base`, plan line 20). A Codex wording check that works from `results/r1/` and runs `cat ../../plan.md` or `cat ../../failures.json` is a hit, and nothing clears it. From the root, the path is `<parent of os tmp>/plan.md`, which is not directly below the parent of the root, so inputPath() fails (metrics.mjs:540). From `tests/` and `results/` it leaves the tree, so `starts.every(...)` fails (metrics.mjs:548-549). The Step 3 name rule does not help either. The wording leak marks its suite `leak suspected` (plan line 52), and runbook step 5 then fails its check "no `leak suspected`" for a reason that is not real. — Evidence: metrics.mjs:538-549; plan lines 20, 42, 52, 139 and 232. — Fix (pick one): (a) put each result at depth 1 (`<tmp>/r<k>/`, starts `tests` plus each `r<k>`). The rescan gets the labels from the `results` of the wording `metrics.json`, so `stageNeedles()` takes them as an optional `startNames`. (b) Keep `results/r<k>/` and write this as a known limit in the decision, the docs and runbook step 5 ("a wording leak line with `../../plan.md` from `results/r<k>/` is a known false hit"), with a metrics test that shows it. Option (a) removes the false hit; option (b) only documents it.

### Non-blocking concerns

- [Test that cannot fail] The `checkWording()` symlink case (plan line 175) puts "the right quote in the outside file" and also makes it "unreadable after the symlink check would pass, so a read throws". An unreadable file cannot match the quote. Also, `readText()` catches the error (judge3.mjs:74), so an implementation that reads first through `readText()` also gives `unsure`, and the test passes without the path check. — Suggestion: keep the outside file readable with the right quote. Then only the path check gives `unsure`, and the assertion can fail.
- [A is never collected, but Step 11 does not say so] Step 11 builds `results` from `runs[v].runDir` and `runs[v].resultCommit`. `resultRuns()` has no `A` key (judge2.mjs:331-332). A's items are `mergeRun.items` (judge3.mjs:803), so A passes every kept non-`aDefect` test and never has a collected failure. Write this in Step 11 ("A has no collected failure; its wording rewordings reach the merge triage as `wording-only`"), so that an implementer does not add an A branch that throws on `path.join(undefined, 'tree')`.
- [Runbook] Step 3 says to read the effort from the first writers' `metrics.json`. `v3Metrics()` records `models` only (judge3.mjs:208), and no metrics file of judge v3 holds the effort. Say that the effort is not recorded, and that the default from `~/.codex/config.toml` applies unless the owner knows the first value.
- [Variant subset] A wording drop depends on the results in the call. So does a nameGuesses() drop today (the existing test at judge3.test.mjs:658-684). A `judge3 --variants B` call can drop a test that C1 fails for a real reason, because C1 is not in the call. Write one line in the docs: a wording drop holds only for the results of that call. The runbook uses all variants, which is correct.
- [Test placement] The judge3.test.mjs bullet (plan line 174) says "`refreshV3Leak()` counts such an entry as 'triage needed'". `refreshV3Leak()` is in rescan.mjs, and its cases are in rescan.test.mjs (plan line 190). Move that sentence to the rescan bullet.
- [Estimate] Runbook step 6 says that a wording session costs "about one triage each". There is no measurement behind this. A wording session reads up to 5 result trees (B, C1 to C4), and a triage reads one. Mark it as an estimate.
- [Exact-name rule limit] The rule checks only backticked tokens of `planQuote`. A plan that names an option without backticks (for example `the option --fast`) is not protected. Only the prompt sentence covers it. Write this as a known limit in the decision.

### Edge cases the plan should address

- One result fails a kept test by wording, and another result fails it by a shape, load, missing or SKIP failure. The test must stay kept (blocking issue 1).
- A Codex wording check that works from `results/r<k>/` and reads `../../plan.md` (blocking issue 2).
- A `judge3 --variants` subset call. The wording drops then hold only for the results of that call.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`resultRuns().runDir`, `extractTree()`, `makeResultCopy()`, `classify()`, `keptIdOf()`, `moveToTry()`, the fake kind lists, `SCHEMAS`, `checkCoverage()`, `V3_DROP_REASONS` at report2.mjs:470 and the row label at report2.mjs:505)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `-triage` occurs only in judge3.mjs, ab-helpers.mjs, judge3.test.mjs and engines.test.mjs; `stageNeedles` has callers in rescan.mjs and variants.mjs)
- [x] Wiring & registration matches the code
- [x] Scope stays inside the goal; no open decision is taken silently (parent item 12 matches)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no HTTP API; CLI cases given)
- [x] Restart after dashboard changes respected (no apps/dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the uncollected-failure case and a symlink test that can fail are missing)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261219-162943-ab-judge3-leak-start-folders.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make Step 12 use the drop rule of the decision. A kept test leaves only when each scored result that fails it (passesUnit() false on a judged file) has a collected failure with a counted wording-only item. A shape, load, missing or SKIP/TODO fail (not collected) keeps the test. Add a judge3.test.mjs case: B rewords (counted wording-only), C1 fails the same test with a shape error or by a missing name, and the test stays kept. (evidence: plan lines 52, 149 and 150; apps/ab-test/judge3.mjs:576-580 and 598-608)
2. Fix the start folders of the Codex wording check. Option (a): put each result at depth 1 (<tmp>/r<k>/, starts tests plus each r<k>; stageNeedles() takes the labels, for example from the results field of the wording metrics.json, when it rescans). Option (b): keep results/r<k>/ and write the false hit of `cat ../../plan.md` from results/r<k>/ as a known limit in the decision, the docs and runbook step 5, with a metrics test. (evidence: apps/ab-test/metrics.mjs:538-549; plan lines 20, 42, 139 and 232)

SHOULD FIX:
1. In the checkWording() symlink test, keep the outside file readable with the right quote, so that only the path check can give unsure. readText() catches a read error. (evidence: plan line 175; apps/ab-test/judge3.mjs:74)
2. In Step 11, say that A never has a collected failure (A's items are mergeRun.items, and resultRuns() has no A). (evidence: apps/ab-test/judge2.mjs:331-332; apps/ab-test/judge3.mjs:803)
3. In runbook step 3, say that the Codex effort is not recorded in the judge v3 metrics.json. (evidence: apps/ab-test/judge3.mjs:208)
4. Write in the docs step that a wording drop holds only for the results of that judge3 call (a --variants subset). (evidence: apps/ab-test/test/judge3.test.mjs:658-684)
5. Move the refreshV3Leak() "triage needed" sentence from the judge3.test.mjs bullet to the rescan.test.mjs bullet. (evidence: plan lines 174 and 190)
6. Mark the wording session cost in runbook step 6 as an estimate (a session reads up to 5 result trees). (evidence: plan line 233)
7. Write the limit of the exact-name rule (only backticked plan tokens) in the decision. (evidence: plan line 52)

ADD THESE EDGE CASES:
- One result fails a kept test by wording and another fails it by a shape, load, missing or SKIP failure: the test stays kept.
- A Codex wording check that works from results/r<k>/ and reads ../../plan.md.
- judge3 --variants subset: the wording drops hold only for the results of that call.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
