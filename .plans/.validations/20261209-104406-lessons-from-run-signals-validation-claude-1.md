**Validation round:** 1

## Plan validation: 20261209-104406-lessons-from-run-signals.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Breaking changes / Discrepancy] The plan says no consumer reads `v` as "exactly 2", but `insightsRuns()` keeps only `line.v === 1` or `line.v === LINE_V`. — `apps/dashboard/insights.mjs:438` (`if (!line || (line.v !== 1 && line.v !== LINE_V)) continue;`), and the plan's Contracts section (plan line 59) and Breaking changes section (plan lines 98-102). — With `LINE_V = 3`, every `v: 2` line (almost the whole run log) drops out of `GET /api/insights`, so the Insights page loses those runs until the upgrade ends. The upgrade takes about 100 ticks, and it never ends for a run whose `.log` is gone, because that line stays `v: 2`. Two existing tests also fail, and the plan does not list either one: `apps/dashboard/test/insights.test.mjs:816-844` expects `['run-b', 'run-a', 'run-d']` ("a v: 3 line is left out", where run-d is `v: 2`), and `apps/dashboard/test/dashboard.test.mjs:3870-3880` appends a `v: 2` line and expects `q.runs.length === 4` and its quality fields. — Fix: in Step 5, change the `insightsRuns()` filter to keep every numeric `v` from 1 to `LINE_V` (for example `typeof line.v !== 'number' || line.v < 1 || line.v > LINE_V` → skip), and update its doc comment (`insights.mjs:430`, "`v` 1 or 2"). In Step 7, update the `insightsRuns` test so that `v: 1`, `v: 2` and `v: 3` lines are kept and a `v: 4` line is left out. Add the `insightsRuns()` filter change and `apps/dashboard/test/dashboard.test.mjs` (which stays green, so it needs no edit, but it must be run) to Affected files, Breaking changes and How to verify. Correct the Contracts sentence.

### Non-blocking concerns

- [Docs / Scope] Step 12 marks item 1 of the parent plan as built, but `docs/roadmap.md:49` still says plan 1 "is written". — Suggestion: add `docs/roadmap.md` to Affected files and update line 49 in Step 12, as the sibling parent plans do (for example roadmap line 47).
- [Tests] The insights test list in Step 7 does not name all the `v: 2` assertions. — `apps/dashboard/test/insights.test.mjs:108, 643, 869, 880, 907-910, 962, 979`. "Each assertion of `v: 2` on a new line" covers them, but the `--migrate` test at line 643 also upgrades a `v: 1` line, and that path now reads the log. — Suggestion: name line 643 (the `--migrate` upgrade test) in Step 7, so the run checks that test's fixture log too.
- [How to verify] The How to verify block does not run `apps/dashboard/test/dashboard.test.mjs`, which pins the Insights runs of `v: 1` and `v: 2` lines (lines 3843-3880). — Suggestion: add `node --test apps/dashboard/test/dashboard.test.mjs` (allowed by `Bash(node --test*)`, `.claude/settings.json:38`), or the "Test (full)" row.
- [Edge / Wording] The head line tells the owner to run `insights.mjs --migrate` for the unread lines. A `v: 2` line whose `.log` is gone stays `v: 2` after `--migrate`, because `syncLedger()` counts it as `changing` (`insights.mjs:582`). So the hint is wrong for those lines, and `unread` never reaches 0. — Suggestion: word the hint as "older lines (run --migrate; a run whose log is gone stays unread)", or count the lines that have no log in a separate number.
- [Scope] The command's default `--min-runs 3` matches the proposal in the parent plan's open decision "Plan 2: the threshold". It is only a default of the CLI, and it does not decide when the conductor asks, so it is not a silent decision. — Suggestion: write one sentence in Context that the default of the CLI does not take that open decision.
- [Spec gap] `lessonList()` with `since`: the plan does not say whether the cost-spike median uses all the lines of the project or only the lines after `since`. — Suggestion: say which (all lines give a stable median).
- [Not verified] The field names of a `permission_denials` entry (`tool_name`, `tool_use_id`, `tool_input`) and the fact that a later result line of the same session repeats the earlier denials. I did not read the real run logs (private data). — What would prove it: one redacted result line from a `.plans/auto-runs/*.log`, quoted in the plan's Harness constraints.

### Edge cases the plan should address

- A `v: 2` line during the upgrade window (the dashboard runs the new code, and the line is not upgraded yet). The Insights page must still show it (see the blocking issue).
- A `v: 2` line whose `.log` was deleted. It is never upgraded, so it must stay visible in Insights and must not make `lessons.mjs` print a `--migrate` hint forever.
- A Timeline `needs you:` title that has a second `: ` (for example `needs you: no rule: F8: env value`). The kind must stay `no rule` (the regex `[^:]+` does this), so add one test for it.
- A result line that holds `permission_denials` and is not valid JSON (a log that was cut off at the end while it was written). It must be skipped, and the test list already covers a bad JSON line.

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all exist; the Contracts claim about `v` readers is wrong, `insights.mjs:438`)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): `insightsRuns()` and `dashboard.test.mjs:3870-3880` are missing
- [x] Wiring & registration matches the code (`redact` is a named export of `watch.mjs:175`, and `watch.mjs` has no imports; `readLedger` and `LEDGER` are exported; `syncLedger()` is called by the watcher at `server.mjs:4199`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; the CLI exit codes are covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` and `Bash(grep *)`, `.claude/settings.json:25,38`; no deny rule matches)

```
Update the plan at .plans/20261209-104406-lessons-from-run-signals.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. insightsRuns() keeps only v 1 and v LINE_V lines, so LINE_V = 3 hides every v: 2 line from the Insights page during the upgrade (and forever for a run whose log is gone). In Step 5, change its filter to keep each numeric v from 1 to LINE_V and update its doc comment ("v 1 or 2"). In Step 7, update the test "insightsRuns: v 1 and v 2 lines ..." so v 1, 2 and 3 are kept and v 4 is left out. Correct the Contracts sentence "None reads v as exactly 2", list insightsRuns() under Breaking changes and Affected files, and add apps/dashboard/test/dashboard.test.mjs (the Insights test that appends a v: 2 line) to How to verify. (evidence: apps/dashboard/insights.mjs:438, apps/dashboard/insights.mjs:430, apps/dashboard/test/insights.test.mjs:816-844, apps/dashboard/test/dashboard.test.mjs:3870-3880)

SHOULD FIX:
1. Add docs/roadmap.md to Affected files and, in Step 12, change "plan 1 ... is written" to built. (evidence: docs/roadmap.md:49)
2. In Step 7, name the --migrate test that asserts the upgrade to v 2, so it now expects v 3 and its fixture log is read. (evidence: apps/dashboard/test/insights.test.mjs:637-643)
3. Word the lessons head-line hint so it does not tell the owner to run --migrate for v 2 lines whose log is gone (they stay v 2). (evidence: apps/dashboard/insights.mjs:582)
4. Say in Context that the CLI default --min-runs 3 does not take the parent's open decision "Plan 2: the threshold". (evidence: .plans/20261209-104405-harness-lessons-parent.md:36)
5. Say whether the cost-spike median in lessonList() uses all lines of the project or only those after --since.

ADD THESE EDGE CASES:
- A v: 2 line during the upgrade window still shows in Insights (insightsRuns test).
- A v: 2 line whose .log is gone: visible in Insights, counted as unread without a misleading --migrate hint.
- A needs-you title with a second ": " keeps the kind before the first colon (needsYouSignals test).

Do not change anything the validation did not flag.
```
