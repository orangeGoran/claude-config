**Validation round:** 3

## Plan validation: 20261208-162824-fresh-session-every-step.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round (caller's briefing): only the measurement changed since round 2 (the new owner bullet under `## Decisions taken for the owner`, line 41, and `## Measurement`, lines 147-177). The rest of the plan was validated in rounds 1 and 2; this round reports other problems only when blocking. None were found.

### Blocking issues

None.

### Non-blocking concerns

- [Measurement] The step table does not sum to the run total, and the plan does not say why. Run 1 rows sum to 80.1M of 81.2M; run 2 rows sum to 41.0M of 42.0M. The gap is the `preflight` rows of all three sessions, `verify › setup` and `compaction` (run 1: 0.19M + 0.18M + 0.33M + 0.15M + 0.26M). — plan lines 162-167; run-usage output of both logs. — Add one sentence under the step table: "preflight, verify › setup and compaction rows are not shown; the step rows plus those rows give the total." Then a reader who compares after-runs (with 5-6 preflights each) does not take the extra preflight cost as a new cost of a step.
- [Measurement] The top-5 label "Read the plan file, 2 calls" of run 1 is only the group `.plans/20261207-123013-run-slot-wait-and-hold.md`. The ship session read the moved copy `.plans/done/20261207-123013-run-slot-wait-and-hold.md` (1 call, 921.9k, 5%, rank 6 in `## Grouped`) as a separate group. So the plan file was read 3 times (once per session), 2.8M carried in total. — plan line 173; `## Grouped` of the run 1 output. — Name the path in the cell (`.plans/<slug>.md`) and add a note that `run-usage.mjs` groups the `.plans/done/` copy apart. Then the check "the plan file is read once per session" (line 176) adds both groups in the after-runs.
- [Format] Item 4 of the numbered list (line 177) comes after the **Before** tables and the "What to look for" paragraph. Markdown then starts a new list there. — plan lines 155-177. — Move the **Before** block after item 4, or indent it under item 3.

### Checked and correct

- Run 1 (`20261207-123013-run-slot-wait-and-hold`, re-run with `--top 10`): all sessions 4015 + 1463003 + 79619835 + 131368 = 81,218,221 → 81.2M; cost $30.29; max context 284529 / 228747 / 258410 → 284.5k / 228.7k / 258.4k; 3 of 3 above 200k. Step rows: implement 6,847,931 (6.8M), test 18,414,284 (18.4M), verify › code-review 6,705,884 (6.7M), verify › test-review 13,796,727 (13.8M), unattributed 13,378,709 (13.4M), ship 20,960,414 (21.0M). Top 5 groups: 1.9M 10% (2 calls), `grep -n` 54 calls 1.7M 10%, `git diff` 18 calls 1.6M 9%, `node --test` 30 calls 8 errors 1.2M 7%, `apps/dashboard/server.mjs` 17 calls 935.1k 5%; 17.9M carried of 61.8M. All match.
- Run 2 (`20261207-093511-unit-suite-reruns`): all sessions 3350 + 1042045 + 40891901 + 61923 = 41,999,219 → 42.0M; cost $19.33; max context 293518 / 187527 / 162866 → 293.5k / 187.5k / 162.9k; 1 of 3 above 200k. Step rows: implement 14,147,063 (14.1M), test 5,103,207 (5.1M), code-review 5,135,999 (5.1M), test-review 6,323,877 (6.3M), unattributed 3,566,676 (3.6M), ship 6,750,199 (6.8M). Top 5 groups: plan file 2 calls 2.2M 21%, skill-auto-pipeline template 1 call 823.3k 8%, `grep -n` 30 calls 799.5k 7%, `suite-mark.selftest.mjs` 2 calls 624.5k 6%, `test/bootstrap-project.test.mjs` 9 calls 617.6k 6%; 10.7M carried of 36.4M. All match.
- The "unattributed" row sits in the verify session in both runs (sessions c43ce5c6 and e0668908), so the column label "verify unattributed" is correct.
- Parent rule: `.plans/20261208-161147-pipeline-diet-3-parent.md:73-74` asks for `run-usage.mjs <run .log> --top [N]` and the step table next to the `--top` list. Plan item 2 (line 152) uses `--top 10` and says "Show the step table and the `--top` list of each run next to each other". Consistent.
- Bar: 120M × 0.75 = 90M (line 153) matches the parent's "at least −25%" (parent line 82). The extra "no session above 200k" is the owner's note (line 41) and fits decision 1A (parent line 78, "about 150–200k"). The plan keeps the 120M baseline for API and web runs and uses this repo's runs only for context size and groups, so the low token totals of this repo (42-81M) do not weaken the bar.
- The note about a finish-only session counting as "unattributed" (line 153) is true: `SHIP_READS` in `.claude/scripts/run-usage.mjs:33` has no `skill-6-finish`.
- Shape matches the sibling plan's **Before** (`.plans/20261208-162759-bookkeeping-by-script.md:224`): same 2 runs, same "recorded 2026-12-08" wording, command named.
- Owner bullet (line 41) says "Measurement only, no scope change"; Goal, Steps, Tests and How to verify are unchanged in content against round 2 as far as this round checked; the Measurement stays outside the run's steps (line 149 "not a step of the run").
- Private data: no `/Users/` path, no `~/Workspace` path, no client name in the plan (grep on the plan file gave no match). The run-usage output has `~/Workspace/claude-config/.plans/auto-runs/...` targets; the plan does not copy them. Session ids are not in the plan.

### Edge cases the plan should address

- After-runs have 5-6 sessions, so 5-6 preflight rows (60-78k context, about 0.2-0.3M tokens each in the Before runs). The comparison of totals should expect about +1M of preflight cost per run; the step-table note above makes that visible.
- A session that compacts has a `compaction` row with max context `n/a`; the "max context of each session" is read from the session's `total` row (line 152 says so), which is correct.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (measurement part; rest validated in rounds 1-2)
- [x] Reference implementation mirrored, deviations justified (not re-checked: unchanged since round 2)
- [x] Breaking changes for changed symbols listed (not re-checked: unchanged since round 2)
- [x] Wiring & registration matches the code (not re-checked: unchanged since round 2)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (not re-checked: unchanged since round 2)

```
Update the plan at .plans/20261208-162824-fresh-session-every-step.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Under the step table of **Before**, add one sentence: the preflight rows, verify › setup and compaction are not shown, so the step rows sum to 80.1M of 81.2M (run 1) and 41.0M of 42.0M (run 2); the after-runs have 5-6 preflight rows. (evidence: plan lines 162-167; run-usage --top 10 output of both logs)
2. In the top-5 table, name the plan file group by its path (`.plans/<slug>.md`) and note that run-usage.mjs groups the `.plans/done/<slug>.md` copy apart (run 1: 1 call, 921.9k, rank 6), so the "read once per session" check adds both groups. (evidence: plan line 173, line 176)
3. Move the **Before** block after item 4, or indent it under item 3, so item 4 stays in the numbered list. (evidence: plan lines 155-177)

ADD THESE EDGE CASES:
- More sessions per run means more preflight rows (about 0.2-0.3M each); compare totals with that in mind.

Do not change anything the validation did not flag.
```
