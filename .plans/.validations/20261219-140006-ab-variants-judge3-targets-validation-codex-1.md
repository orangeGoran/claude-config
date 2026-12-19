## Plan validation (codex): 20261219-140006-ab-variants-judge3-targets.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner rule] The runbook says never to delete or move anything below the harness root, but the proposed commands use helpers that remove retest copies and output folders and rename stage folders on retry. Judge v3 also plans to remove installed suite files and rename failed stages — [variants.mjs:278](/Users/gorantubic/Workspace/claude-config/apps/ab-test/variants.mjs:278), [variants.mjs:130](/Users/gorantubic/Workspace/claude-config/apps/ab-test/variants.mjs:130), [judge v3 plan:55](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:55) — the runbook can violate the stated owner rule. Ask the owner to resolve its scope and specify a compatible implementation and retry flow.
- [Copy preparation] The plan promises the base bootstrap file in every judge copy, but only prepares result copies explicitly. `makeMergeCopy()` archives the requested commit, initializes a new repository with no `origin/main`, and runs setup itself. The merge copy can therefore use the merge commit’s bootstrap and cannot use the proposed checkout helper unchanged — [plan:169](/Users/gorantubic/Workspace/claude-config/.plans/20261219-140006-ab-variants-judge3-targets.md:169), [judge.mjs:395](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge.mjs:395) — the merge and result suites can run different test commands. Specify how to restore the sandbox base bootstrap before setup in archive-based copies without running setup twice; test a merge that changes it.
- [Isolation] The new requirements session is included in judge3, but `makeRequirements()` has no target deny paths or leak scan and the plan does not change it — [plan:37](/Users/gorantubic/Workspace/claude-config/.plans/20261219-140006-ab-variants-judge3-targets.md:37), [judge2.mjs:104](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge2.mjs:104) — a Codex read of another checkout can contaminate the shared requirements without being reported. Add the target-aware scan, propagate a suspected leak to the v3 result, and test it.
- [Cost accounting] `makeRequirements()` measures usage but returns neither usage on failure nor usage in its success result; failed attempts are not retained as cost stages. The plan calls it and requires requirements usage in the judge cost — [judge2.mjs:130](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge2.mjs:130), [judge2.mjs:140](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge2.mjs:140), [plan:169](/Users/gorantubic/Workspace/claude-config/.plans/20261219-140006-ab-variants-judge3-targets.md:169) — retries can be omitted from the reported token cost. Specify durable accounting for every attempt, including stops, failures and reuse, without double counting.
- [Result parsing] The parser returns `NOT_JUDGED` when a file contains only skipped or pending tests. Adding `skipped` only to judged results leaves that case unjudged, although judge v3 must drop a skipped merge test and count a skipped result test as a failure — [judge.mjs:254](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge.mjs:254), [judge v3 plan:48](/Users/gorantubic/Workspace/claude-config/.plans/20261218-135732-ab-judge-v3-acceptance-tests.md:48) — scores and exclusion reasons can be wrong. Define and test all-skipped files on both merge and result copies.
- [Name-guess detection] For a failed assertion, `parseJestJson()` keeps only the first failure-message line and discards the rest; the plan changes only passes and skips — [judge.mjs:250](/Users/gorantubic/Workspace/claude-config/apps/ab-test/judge.mjs:250), [plan:159](/Users/gorantubic/Workspace/claude-config/.plans/20261219-140006-ab-variants-judge3-targets.md:159) — a missing-name diagnostic on a later line cannot reach classification or `nameGuesses()`, so a biased test can remain in the score. Preserve the relevant diagnostic lines and test the parser-to-score path with multiline Jest and Vitest failures.

### Non-blocking concerns

- [Future reference] Judge v3 has not landed in this checkout, so its final files, signatures and wiring are not verified. Recheck them against the merged implementation before implementing this plan — [plan:23](/Users/gorantubic/Workspace/claude-config/.plans/20261219-140006-ab-variants-judge3-targets.md:23).
- [Measured claims] The cost estimates and target-repository observations were not verified in this read-only repository review. Their source data and real target runs would be needed to verify them — [plan:52](/Users/gorantubic/Workspace/claude-config/.plans/20261219-140006-ab-variants-judge3-targets.md:52).

### Edge cases the plan should address

- A requirements session stops after consuming tokens, then succeeds on retry — its cost and any leak must remain visible.
- A whole suite is skipped on the merge or on a result — the two cases have different scoring outcomes.
- The merge changes `.claude/bootstrap.json` — all copies must still use the same base test command.
- A failed assertion places a missing-export or missing-module diagnostic after its first line — the name check must still see it.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261219-140006-ab-variants-judge3-targets.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Ask the owner to resolve the scope of the rule against deleting or moving anything below the harness root. Specify an implementation and retry flow compatible with the answer: existing retests remove copies and output folders, stage retries rename folders, and judge v3 removes installed files and renames failed stages (evidence: apps/ab-test/variants.mjs:278, apps/ab-test/variants.mjs:130, .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:55).
2. Specify how archive-based base and merge copies receive the sandbox base .claude/bootstrap.json before setup, without running setup twice. Add a test where the merge changes that file. makeMergeCopy initializes a repository with no origin/main and currently runs setup itself (evidence: apps/ab-test/judge.mjs:395, apps/ab-test/judge.mjs:401, .plans/20261219-140006-ab-variants-judge3-targets.md:169).
3. Extend the requirements session with the target deny-path leak scan, propagate a suspected leak to the v3 result, and test a Codex read of a denied path (evidence: apps/ab-test/judge2.mjs:104, .plans/20261219-140006-ab-variants-judge3-targets.md:37).
4. Specify durable requirements-session token accounting for every attempt, including failed and stopped attempts and reuse, without double counting; test a failed or stopped attempt followed by success (evidence: apps/ab-test/judge2.mjs:130, apps/ab-test/judge2.mjs:140, .plans/20261219-140006-ab-variants-judge3-targets.md:169).
5. Define and test all-skipped Jest and Vitest files on merge and result copies so skipped tests follow the v3 scoring rules instead of becoming unjudged (evidence: apps/ab-test/judge.mjs:254, .plans/20261218-135732-ab-judge-v3-acceptance-tests.md:48).
6. Preserve relevant multiline assertion diagnostics for classification and name-guess detection, and test the complete parser-to-score path for Jest and Vitest failures with the missing name after the first line (evidence: apps/ab-test/judge.mjs:250, .plans/20261219-140006-ab-variants-judge3-targets.md:159).

SHOULD FIX:
1. Recheck the judge v3 files, signatures and wiring against the merged implementation before implementing this plan; they are not yet verifiable in the current checkout (evidence: .plans/20261219-140006-ab-variants-judge3-targets.md:23).

ADD THESE EDGE CASES:
- A requirements session stops after consuming tokens and then succeeds on retry.
- A whole suite is skipped on the merge or on a result.
- The merge changes .claude/bootstrap.json.
- A failed assertion places its missing-name diagnostic after the first line.

Do not change anything the validation did not flag.
```