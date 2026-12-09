**Validation round:** 4

## Plan validation: 20261209-104406-lessons-from-run-signals.md

**Verdict:** APPROVE WITH CHANGES

The round 3 edits hold. I checked every test value in Steps 1, 3, 4 and 10 against the step rules, and each one follows from them. Four fixes did not reach every section that names their subject (Contracts `last`, the Context null rule, two docs sentences), and one input form can crash `refusedShape()`. None of these gives wrong or unsafe work if the implementer follows the Steps, so nothing is blocking.

### Blocking issues

None.

### Non-blocking concerns

- [Cross-reference / Contracts] The round 3 fix "`last: null` when no run of the key has a valid `ended`" is in Step 10 (plan line 126) but not in **Contracts** (plan line 64: "`last` is the ISO `ended` of the newest run"). Plan 2 reads this shape. — plan:64 vs plan:126 — Contracts: "`last` is the ISO `ended` of the newest run, or `null` when no run of the key has a valid `ended`". Also say where a `null` `last` sorts in the lesson order (Step 10 sorts "by `last` (newest first)": I assume `null` sorts last).
- [Cross-reference / Context vs Step 4] Context (plan:41) says "A part is `null` when its source was never read (no log read for this line and no earlier line with that part; no report; a report with no `## Timeline` section)". After the round 3 H4 fix, Step 4 (plan:117) keeps the previous `needsYou` when the report is missing or has no Timeline. So `needsYou` is `null` only when there is also no earlier line with that part. The Context sentence reads as if a missing report always gives `null`. — plan:41 vs plan:117 — Change it to: "…; for `needsYou`: no report or no `## Timeline` section, and no earlier line with that part".
- [Docs: current state only] Step 12 (plan:130) does not name two sentences of `docs/plans-dashboard.md:917` that become wrong. (1) "so after the restart a new run can wait a few ticks": Breaking changes (plan:107) now says about 100 ticks, or `--migrate` once. (2) "A run whose `.log` file is gone keeps its `v: 1` line": after this change it also keeps a `v: 2` line. — docs/plans-dashboard.md:917 — Add both sentences to the Step 12 edit list: "about 100 ticks unless `--migrate` runs once after the restart", and "keeps its `v: 1` or `v: 2` line".
- [Robustness / wrong data] Step 1 reads `tool_input.file_path` / `tool_input.command` (plan:114). Step 2 skips only entries that are not objects (plan:115). An entry such as `{ tool_name: 'Write', tool_input: null }`, or one with no `tool_input`, throws a TypeError. That error goes to the catch in `syncLedger()` (`apps/dashboard/insights.mjs:617-620`): the run goes into `failed` and gets no line. The retry after 10 minutes fails the same way, so the run never gets its cost and outcome line, and an older line is never upgraded. — insights.mjs:617-620; plan:114-115 — In Step 1, read `tool_input` only when it is an object (else treat it as `{}`), and read `file_path` / `command` only when they are strings. Add `refusedShape` tests: `{ tool_name: 'Write', tool_input: null }` → `Write (other)`; `{ tool_name: 'Bash' }` (no `tool_input`) → `Bash (unknown)`.
- [Tests can pass when wrong] The `stoppedKey` test `BLOCKED: merge conflict in docs/roadmap.md and .plans/x.md` → `stopped:blocked merge conflict in and` (plan:161) gives exactly 4 plain words. So it does not test the "at most 4" cap, even though it says it does. — plan:161 — Add a case with 5 or more plain words, for example `BLOCKED — the browser test did not start` → `stopped:blocked the browser test did`.
- [Reference implementation / silent deviation] Step 10 says a bad option exits 2 (plan:128). The mirrored `insights.mjs` `main()` exits 1 for an unknown option (`apps/dashboard/insights.mjs:899`, tested at `test/insights.test.mjs:651-653`). — Either keep 2 and add one reason under Deviations (for example: 2 is the usual exit code for bad usage, and 1 means a read error), or use 1.
- [Edge / output] `formatLessons()` prints `Lessons: the run log is empty (<path>).` when `runCount` is 0 (plan:127). `runCount` counts only the lines that pass `--since` (plan:126), so `--since 2027-01-01` on a full run log says the log is empty. — plan:126-127 — Print the empty-log line only when the Map is empty. When `--since` leaves no line, print a "no runs since <date>" line. Add a test for it.
- [Edge / shell rule] Step 1 counts any line end outside quotes as compound (plan:114). A command that ends with one line end (`npm test\n`) is then `compound` and not `npm test`. — plan:114 — Remove the trailing white space before the split, or count only a line end that has more text after it. Add a test.
- [Key forms] "Any other tool: its name" (plan:114) stores `tool_name` with no form check. Every other key part has a fixed form. — plan:114 — Keep the name when it matches `/^[\w.-]+$/`, else `(tool)`. This is consistent with the Context rule "keys have a fixed form".

### Edge cases the plan should address

- A Timeline line `needs you: <kind>` with no second `:` (no title part) does not match the Step 3 regex, so it is not counted. Say if this is intended. The template always writes `needs you: <kind>: <question title>` (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:231`), so a short line is a format error.
- The `formatLessons()` count text when `--limit` does not cut the list (the Goal shows only `(20 of 31)`), and the text when no key reaches `--min-runs` (a "none" line).
- A `tool_input.file_path` that is a relative path (`Edit` of `src/app.ts` is tested) and a path that only starts with `.claude/` with no leading `/`: say in Step 1 how the area test matches both (`/^(.*\/)?\.claude\//`).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. I checked: `insights.mjs` `LINE_V` (84), `CARRIED` (39), `statusOutcome` (47-49), `runRecord` (174), `readLedger` (209), `insightsRuns` (435-438), `syncLedger` old/reuse/maxBytes (585-616), `main`/`USAGE`/`isMain` (890-932); the test names and `v: 2` asserts at `insights.test.mjs` 108, 869-910 (`rq` picks only `v` and the quality fields), 946/962/979, 996/1002, 1015, 643, 816/825; `dashboard.test.mjs` 3871-3874; `render.mjs:622` row form; `.claude/bootstrap.json` 126-129; `AGENTS.md:121`; `docs/plans-dashboard.md` 915-925; `docs/roadmap.md:49`; `run-report.mjs` Timeline format; the SKILL.md `needs you:` line; `redact()` in `watch.mjs:175`; `run-usage.mjs` ` › ` phase names; `permission_denials` in the repo's run logs (seen in the file names only, no content printed).
- [x] Reference implementation mirrored, deviations justified (except the exit code, see the concerns)
- [x] Breaking changes for changed symbols listed (consumer search done: `server.mjs`, `insights.test.mjs`, `dashboard.test.mjs`, `watcher.test.mjs` (cost only, round 3 H11))
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint changes)
- [x] Restart after dashboard changes respected (restart and `--migrate` are under Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up values; round 3 H3 accepted)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (`npm test` globs `apps/*/test/*.test.mjs`, so the new files run)
- [ ] Docs: current state only respected (two sentences of `docs/plans-dashboard.md:917` are not in Step 12)
- [x] Contracts respected (no shared contract source; the shape is local and stated)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run: `Bash(node --test*)`, `Bash(grep *)`, `Bash(node .claude/scripts/changelog-validate.mjs*)`, `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json`; no deny rule matches. The `LINE_V = 3` grep fails today (`LINE_V = 2`). The two `lessons.mjs` greps fail until the row and the section exist.

```
Update the plan at .plans/20261209-104406-lessons-from-run-signals.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Contracts, say that `last` is the ISO `ended` of the newest run, or null when no run of the key has a valid `ended`, and say where a null `last` sorts in the lesson order (evidence: plan line 64 vs Step 10 line 126).
2. In Context (the "Two separate parts per line" item), say that `needsYou` is null only when there is no report or no `## Timeline` section AND no earlier line with that part, to match Step 4 (evidence: plan line 41 vs line 117).
3. In Step 12, also change two sentences of docs/plans-dashboard.md line 917: "a new run can wait a few ticks" becomes "about 100 ticks, unless `--migrate` runs once after the restart", and "keeps its `v: 1` line" becomes "keeps its `v: 1` or `v: 2` line" (evidence: docs/plans-dashboard.md:917; Breaking changes, plan line 107).
4. In Step 1, read `tool_input` only when it is an object (else use {}), and read `file_path` / `notebook_path` / `path` / `command` only when they are strings. Add the refusedShape tests `{ tool_name: 'Write', tool_input: null }` → `Write (other)` and `{ tool_name: 'Bash' }` → `Bash (unknown)`. A throw here makes syncLedger() put the run into `failed` with no line, again at every retry (evidence: apps/dashboard/insights.mjs:617-620).
5. Add a stoppedKey test with 5 or more plain words, so that the "at most 4" cap is tested (for example `BLOCKED — the browser test did not start` → `stopped:blocked the browser test did`) (evidence: plan line 161).
6. Give a reason under Deviations for exit code 2 on a bad option (insights.mjs main() exits 1), or use 1 (evidence: apps/dashboard/insights.mjs:899).
7. Print "the run log is empty" only when the run log has no line. When `--since` leaves no line, print a "no runs since <date>" line, and add a test (evidence: plan lines 126-127).
8. In shellWords(), do not count a trailing line end as compound (remove the trailing white space first), and add a test with `npm test` plus a line end → not compound (evidence: plan line 114).
9. For "any other tool", keep the tool name only when it matches /^[\w.-]+$/, else `(tool)`, so that every key part has a fixed form (evidence: plan line 114).

ADD THESE EDGE CASES:
- A Timeline line `needs you: <kind>` with no second colon is not counted (say that this is intended: the template always writes a title).
- The formatLessons() count text when --limit does not cut the list, and the line when no key reaches --min-runs.
- The file-tool area match for a relative path that starts with `.claude/` and for an absolute path that has `/.claude/` in it.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

.plans/.validations/20261209-104406-lessons-from-run-signals-validation-claude-4.md
