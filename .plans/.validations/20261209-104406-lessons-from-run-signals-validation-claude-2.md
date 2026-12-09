**Validation round:** 2

## Plan validation: 20261209-104406-lessons-from-run-signals.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes are in place and they are correct. The `insightsRuns()` version range, `readLedger({ strict })`, the `{ refused, needsYou }` shape (it is the same in Goal, Contracts, Steps 4 and 10, and Tests), the How to verify additions, the roadmap step and the median-over-all-lines rule all check out against the code. One real discrepancy is left: the plan gives three different rules for the stored command example (`refusedExample()`), and Step 2 as written fails the plan's own unit tests.

### Round-1 fixes checked

- F1 `insightsRuns()`: `apps/dashboard/insights.mjs:438` keeps only `line.v !== 1 && line.v !== LINE_V`. Step 6 changes it to integer `v` 1..`LINE_V`, which is correct. The existing test `apps/dashboard/test/insights.test.mjs:816-830` puts in a `v: 3` line and expects it left out ("a v: 3 line is left out"). Step 8 and Tests change it to `v: 4` plus a non-integer `v`. `apps/dashboard/test/dashboard.test.mjs:3870-3874` appends a `v: 2` line and expects 4 runs, so the "unchanged, passes" claim holds.
- F2 `readLedger()`: `insights.mjs:209-213` catches every error. The new optional `{ strict }` does not change the other callers (`cachedLedger()` at line 231 calls `readLedger(file)`). Fine.
- F3 signals shape: `syncLedger()` passes `logText: null` when the log is unchanged (`insights.mjs:594-601`). Step 4 keeps `previous.signals.refused` as it is, so no part is truncated again. Fine.
- F5 verify commands: `node --test*` (`.claude/settings.json:38`), `grep *` (25), `changelog-validate.mjs*` (46), `check-slot.mjs *` (36). No deny rule matches.
- F6 roadmap: `docs/roadmap.md:49` has "plan 1 (…) is written". Step 13 changes it. Fine.
- F7 `--migrate` test: `insights.test.mjs:637-643` asserts `.v, 2`. Step 8 names it. Fine.

### Blocking issues

- [Discrepancy] The rule for the stored command example has three versions, and Step 2 contradicts the Tests and the Context. Evidence: plan line 113 (Step 2) says "the shape words, plus the next word when it is not quoted and has no `=` or `:` (a sub-command or a path, home folder as `~`)". Plan line 43 (Context) says "every word after a flag [is] left out". Plan line 139 (Tests) expects `mysql -u ana --password hunter2-test db` → `mysql -u …` and `git -C /Users/ana/code/acme-api log -1` → `git -C …`. Plan line 15 (Goal example) shows `'git -C ~/code/acme-api log …'` and `'npm test && npm …'`, but the compound rule of Step 2 and the Tests give `npm test …`. Why it breaks: an implementer who follows Step 2 gets `mysql -u ana …` and `git -C ~/code/acme-api …`, which fails the plan's own unit tests and keeps a flag argument (a user name) that the Context says must go. Fix: in Step 2, add the next word only when the last shape word is not a flag. Then change the Goal example to `git -C …` and `npm test …`.

### Non-blocking concerns

- [Tests] Step 8 asserts that the upgraded line's `signals.refused` "has the refused call of the fixture log". No fixture log of `insights.test.mjs` has `permission_denials` today: `LOG_ONE` and `result()` are at `apps/dashboard/test/insights.test.mjs:31-37,67`. Say that the upgrade test writes its run with a log that has a result line with one `permission_denials` entry (`putRun(p, 'run-a', { log: … })`). The `cost` of 9.99 still proves that the usage was not parsed again.
- [Docs] `docs/plans-dashboard.md:925` says "`upgraded` (`v: 1` lines given a `v: 2` line from the same files)". Step 12 names only the line-917 sentence. Name line 925 too, or the doc will still say `v: 2` after the change.
- [Spec] Step 10 `lessonList()` does not say whether `runs`, `projects` and `unread` count all lines or only the lines after `--since`. Pick one (the lines after the filter is the natural pick, because the head line shows the `from`–`to` dates) and test it.
- [Spec] `stoppedKey()` says "paths → `<path>`" but does not define a path. Define it (for example, a word that contains `/`, or that ends in a file suffix such as `.md`), so `docs/roadmap.md` and `.plans/x.md` both match as the test expects.
- [Tests] Breaking changes says a run whose log is gone keeps its older line. The existing test `insights.test.mjs:1015` covers only a `v: 1` line. Add a `v: 2` case, so its `insightsRuns()` visibility is proved after `LINE_V` 3.

### Edge cases the plan should address

- A Bash denial whose `tool_input.command` is missing or not a string: `refusedShape()` should give `Bash` and not throw. Step 1 covers "a missing input", not a non-string command.
- A `needs you:` Timeline line whose kind holds no `:` but whose title is empty (`needs you: no rule:`): the regex needs `(.+)`, so the line is not counted. Say if that is intended.
- `--since` with a valid format but an impossible date (`2026-13-40`): exit 2 with the usage line, the same as a bad format.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint: N/A)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (line 925 of docs/plans-dashboard.md not named)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261209-104406-lessons-from-run-signals.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make one rule for the stored command example. In Step 2, add the next word only when the last shape word is not a flag (a word after a flag is always left out), as the Context and the Tests say. Change the Goal example (step 2) to `example: 'npm test …'` and `example: 'git -C …'`. (evidence: plan lines 15, 43, 113, 139)

SHOULD FIX:
1. In Step 8, say that the upgrade test writes its run with a log that has a result line with one `permission_denials` entry: no fixture log has one today. (evidence: apps/dashboard/test/insights.test.mjs:31-37, 67)
2. In Step 12, also update the `upgraded` description of the --migrate paragraph ("`v: 1` lines given a `v: 2` line"). (evidence: docs/plans-dashboard.md:925)
3. In Step 10, say whether `runs`, `projects` and `unread` of `lessonList()` count all lines or only the lines after `since`, and add a test for it.
4. In Step 10 `stoppedKey()`, define a path (for example, a word that contains `/` or ends in a file suffix).
5. Add a `v: 2` case to the "log is gone" test (the older line stays, and `insightsRuns()` shows it). (evidence: apps/dashboard/test/insights.test.mjs:1015)

ADD THESE EDGE CASES:
- A Bash denial whose `tool_input.command` is missing or not a string gives the shape `Bash` and does not throw.
- `needs you: <kind>:` with an empty title: say if it counts.
- `--since 2026-13-40` (an impossible date) gives exit 2 and the usage line.

Do not change anything the validation did not flag.
```
