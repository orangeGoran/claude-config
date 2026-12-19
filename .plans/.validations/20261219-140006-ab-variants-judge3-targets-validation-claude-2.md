**Validation round:** 2

## Plan validation: 20261219-140006-ab-variants-judge3-targets.md

**Verdict:** APPROVE WITH CHANGES

Most round 1 fixes are correct and reached the sections they need: makeMergeCopy `bootstrapFrom`; makeRequirements `others`, leak, usage and the tries file, with the cost.json rebuild; parseJestJson comments and all-skipped files; the anchored exclude lines; signals; the judge3 base and merge setup failure; the writer path rule; the removed judge v3 refusal; and the cost numbers. I checked each one against main and against the judge v3 plan text. Two round 1 edits are incomplete: the F18 fix did not reach step 2, and the round 1 note now sits inside the cost table and breaks it. Some existing tests that the new rules turn red are not named, and the fake env modes have no route to the fake `pnpm` and the fake check-slot. Nothing gives wrong or unsafe work, so nothing is blocking.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy, round 1 fix incomplete (F18)] Step 2 still says `git -C <copy> checkout origin/main -- .claude/bootstrap.json` "(when `origin/main` has the file)". The decision (plan line 35) now says "the checkout always runs, as today". Today's code always runs it and throws when it fails (`apps/ab-test/judge.mjs:476`). An implementer who follows step 2 makes it conditional, so a copy with no base test command goes on silently. Fix: remove the parenthesis from step 2 (plan line 173).
- [Doc, new in round 1] The note "Done stages only; the `.try-<k>` folders … are not in the ranges." (plan line 67) sits between table rows 66 and 68. GFM reads it as a one-cell table row, so the "Requirement list" and "A" rows render under a broken row. Fix: move the note below the table (after line 69).
- [Breaking changes, consumer search] Two existing tests assert the old behaviour, and the plan does not name them:
  - `apps/ab-test/test/judge.test.mjs:212` asserts that an all-`skipped`/`pending` file is `judged: false`. This is not a `deepEqual` case, so the step 2 instruction ("Update the `deepEqual` cases") does not cover it.
  - `apps/ab-test/test/ab-command.test.mjs:512-524` ("rescan --target rescans the B runs only and leaves a stage folder unchanged") asserts that the logs are only `['b-1: active 10 min, no leak']` and that the stage metrics are unchanged. Step 14 turns both red.
  - Fix: name both cases in Breaking changes and in steps 2 and 16, as "change to the new rule".
- [Tests, harness gap] Step 8 adds the env modes `FAKE_PNPM_FAIL_AT`, `FAKE_PNPM_DEBUG` and `FAKE_JEST_MARKS`. Neither the setup nor the test runs see the harness env. They get `envOf()` (`apps/ab-test/side-b.mjs:68-81`): `ENV_KEYS` (`side-b.mjs:19`) plus `target.envKeys`. Today's tests pass their fake keys through `envKeys` (`apps/ab-test/test/judge.test.mjs:563` `FAKE_KEYS`; `apps/ab-test/test/ab-command.test.mjs:500` `envKeys: ['FAKE_PNPM_SLEEP', 'FAKE_PNPM_MAKE']`). Fix: in step 8, say that the fake target lists these 3 names in `envKeys`. The names pass `badEnvName()` (`apps/ab-test/targets.mjs:15,41-46`).
- [Contracts / step 3] `checkTarget()` builds a new object with fixed keys (`apps/ab-test/targets.mjs:55-69`), so a checked `acceptance` is lost unless step 3 also adds it to `out`. The targets test "a valid `acceptance` is kept" catches this. Fix: say it in step 3 ("and put it in the filled target, `acceptance: t.acceptance ?? null`").
- [Contracts] `judge3()` gets a new `root` argument: step 16 says "both branches … pass `root`", and the judge v3 signature has no `root` (judge v3 plan line 168). The Contracts section does not list it. `judge2.mjs` also needs a new import of `writeSubmodule` from `sandbox.mjs` for `extractTree()`: today only `judge.mjs` imports it (`apps/ab-test/judge.mjs:8`, `apps/ab-test/judge2.mjs:9`). The Wiring table does not list it. Fix: add `judge3()` `root` to Contracts and the `writeSubmodule` import to Wiring.
- [Affected files] The `apps/ab-test/test/judge2.test.mjs` line names only "extractTree() with submodules, the refusal text". Step 10 and the Tests section also add `makeRequirements()` cases there (others/leak, the tries file, usage). Fix: add them to that line.
- [Edge case, step 6] `git ls-files --others --exclude-standard` with no `-z` quotes a path that holds non-ASCII bytes, `"` or `\` (core.quotePath). The quoted text then becomes a wrong exclude line, and the setup file counts in the fix diff. A path that ends with a space also needs a `\` before that space in a gitignore line. Fix: use `-z`, and escape a trailing space as well.
- [Signal path, step 7] `fixRetest()` catches every error into a note today (`apps/ab-test/variants.mjs:580-586`), and `runVariants()` ignores its return value (`variants.mjs:887-889`). "`fixRetest()` end[s] the chain" is not possible as written. Also, the inline retest of `runFix()` with `retestNow: true` (`variants.mjs:673-675`) still turns a signal into a note. Fix: `fixRetest()` rethrows an error with `signal` (or gives it back), `runVariants()` calls `stopWith()` with it, and `runFix()` with `retestNow` gives `stopped: signal`.
- [Tests, harness] "a SIGTERM to the harness during the `x-1` setup" sits in `variants.test.mjs`. A SIGTERM to the test process itself is fragile. The existing pattern spawns `ab.mjs` as a child and sends it SIGTERM (`apps/ab-test/test/ab-command.test.mjs:601-616`). Fix: put this case (and the retest-signal case) in `ab-command.test.mjs` with a spawned child, or say how `variants.test.mjs` sends the signal.
- [Template, step size] Steps 11, 12 and 15 each hold many sub-changes: step 12 alone has about 10 separate behaviours. They are far longer than 2–5 minutes. Fix (optional): split step 12 into requirements/cost, copies/setup and runSuites/Jest parts.
- [Edge case, judge3 order] In the judge v3 order (judge v3 plan line 168), the writers run before the base and merge copies. So a failed base or merge setup ends judge3 after the writer tokens are spent. A rerun reuses a done writer (plan line 39), so no tokens are lost twice. But `judge/v3/` now exists, so `v3TestsExist()` refuses every later `variants` call on that ticket (judge v3 plan line 51). The runbook order (variants first) avoids this. Fix: name it in the docs step ("a judge3 call, also a failed one, ends the variants of that ticket").

### Edge cases the plan should address

- A Jest `failureMessages[0]` stack trace holds absolute copy paths (`at Object.<anonymous> (/…/judge/v3/C3-copy/src/…)`). These lines now go into `comments`, so into `failures.json` for the triage, and into `classify()` of phase 2. A stack line can then match a `SHAPE_PATTERNS` text by chance. Consider leaving out the lines that start with `at `.
- A setup in `v3/base` and in `v3/merge` writes the same untracked files as in a result copy. This is fine (`runSetup()` fails only on tracked files), but B's result copy holds B's setup files in its strip commit, so a setup that writes them again with other content fails. This is named. The smoke ticket should check it first on the api target (the runbook says the owner reads the lines).
- The requirements session of a target runs with `envOf()` with no `target` (`apps/ab-test/judge2.mjs:124`). That is fine because it reads only `plan.md`, but the docs should not claim that "every session gets the target env".

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (main symbols checked; judge v3 names checked against its plan text)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `judge.test.mjs:212` and `ab-command.test.mjs:512` not named
- [ ] Wiring & registration matches the code: the `writeSubmodule` import into `judge2.mjs` and `judge3()` `root` are missing
- [x] Scope stays inside the goal; no open decision is taken silently (the scratch-removal scope is a question with option A)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no HTTP API; CLI refusals covered)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up values; no root path in the report)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json:38` and `RUN_EXTRA_ALLOW`)

```
Update the plan at .plans/20261219-140006-ab-variants-judge3-targets.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 2, remove "(when `origin/main` has the file)": the checkout always runs, as in the decision and in judge() today (evidence: plan line 35 vs line 173; apps/ab-test/judge.mjs:476).
2. Move the note "Done stages only; the `.try-<k>` folders ... are not in the ranges." below the cost table; inside the table it breaks the rows after it (evidence: plan lines 66-69).
3. Name the 2 existing tests that the new rules turn red: apps/ab-test/test/judge.test.mjs:212 (an all-skipped file is `judged: false`) in Breaking changes and step 2; apps/ab-test/test/ab-command.test.mjs:512-524 (rescan --target leaves the stages unchanged) in Breaking changes and step 16, both as "change to the new rule".
4. In step 8, say that the fake target lists FAKE_PNPM_FAIL_AT, FAKE_PNPM_DEBUG and FAKE_JEST_MARKS in `envKeys`; envOf() passes only ENV_KEYS and target.envKeys (evidence: apps/ab-test/side-b.mjs:19,68-81; apps/ab-test/test/judge.test.mjs:563; apps/ab-test/test/ab-command.test.mjs:500).
5. In step 3, say that checkTarget() puts the checked `acceptance` into the filled target (`acceptance: t.acceptance ?? null`); today it builds `out` with fixed keys (evidence: apps/ab-test/targets.mjs:55-69).
6. Add `judge3()` `root` (new argument) to Contracts, and the new import of `writeSubmodule` from sandbox.mjs into judge2.mjs to Wiring & registration (evidence: apps/ab-test/judge2.mjs:9; judge v3 plan line 168).
7. In Affected files, the judge2.test.mjs line: add the makeRequirements() cases (others and leak, the tries file, usage) (evidence: plan step 10 and Tests).
8. In step 6, use `git ls-files -z --others --exclude-standard` and escape a trailing space too, so a quoted path does not give a wrong exclude line.
9. In step 7, make the signal path concrete: fixRetest() rethrows an error with `signal` (today it catches every error into a note), runVariants() ends the chain with stopWith(), and runFix() with retestNow gives `stopped: signal` (evidence: apps/ab-test/variants.mjs:580-586, 673-675, 887-889).
10. Put the SIGTERM cases (x-1 setup, retest copy setup) in ab-command.test.mjs with a spawned ab.mjs child, as the run-b signal test does, or say how variants.test.mjs sends the signal (evidence: apps/ab-test/test/ab-command.test.mjs:601-616).
11. Optional: split step 12 into smaller steps (requirements and cost; copies and setup; runSuites with Jest JSON).

ADD THESE EDGE CASES:
- A judge3 call that ends early (for example a failed base setup after the writers ran) leaves judge/v3/, so v3TestsExist() refuses later `variants` calls on that ticket; name it in the docs and the runbook.
- Jest stack trace lines (`at ...` with absolute copy paths) now go into `comments` and failures.json; consider leaving them out, so a stack line cannot match a shape pattern by chance.
- The requirements session runs with no target env (judge2.mjs:124); the docs must not claim that every session gets the target env.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
