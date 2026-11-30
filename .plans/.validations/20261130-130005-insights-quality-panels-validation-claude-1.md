**Validation round:** 1

## Plan validation: 20261130-130005-insights-quality-panels.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan is sound. The upgrade logic in `syncLedger()`, the `CARRIED` change, the wiring and the tests all match the code. One rule is wrong for real data: the `Revert checks:` regex in step 2 accepts only the exact template line. 5 of the about 19 finished run reports in this repo have a longer line, so the regex reads them as "no data". The plan says the line rules cover "the small variations of the real reports" (plan line 39), so this must change.

### Blocking issues

- [Discrepancy / wrong data] The Revert regex `/^\s*Revert checks: (\d+) killed, (\d+) survived, (\d+) invalid\.?\s*$/` (plan step 2, line 119) misses the real variants of the line. Evidence: the run reports in `.plans/auto-runs/` (gitignored, read only, no content copied) have a `Revert checks:` line under `## Test review` with a note in parentheses after `killed` (for example `<k> killed (<ids>), <s> survived, …`), or a tail after `invalid` (`invalid (<note>…`, `invalid; <n> not run …`). I counted it with `grep -r -c -E "^\s*Revert checks: [0-9]+ killed, [0-9]+ survived, [0-9]+ invalid\.?\s*$" .plans/auto-runs --include "2026*[0-9]-[a-z]*[a-z].md"`: 5 finished run reports (`20261123-102654-event-watcher-and-waits-for.md`, `20261123-111046-validation-report-names.md`, `20261126-125107-fast-api-state.md`, `20261127-230101-contracts-jump-autopilot.md`, `20261129-172837-conductor-chat-and-events.md`) give 0 matches. Each of them has a valid line in the section. The test-review template (`.claude/skills/test-review/SKILL.md:79`) shows the exact shape, but the agents add notes to it. Why it breaks: the Revert checks panel shows "no data" for about a quarter of the real runs. The plan's Context (line 28: "the Revert line is alone on its line") and Decision (line 39: "the small variations of the real reports") say that these lines count. Fix: allow an optional `(…)` note after each count and any text after the word `invalid`. For example: `/^\s*Revert checks: (\d+) killed(?:\s*\([^)\n]*\))?, (\d+) survived(?:\s*\([^)\n]*\))?, (\d+) invalid\b/`. Add one unit test for each variant: a note after `killed`, `(…)` after `invalid`, `; … not run` after `invalid`. Change the Decisions text on line 39 to match.

### Non-blocking concerns

- [Edge case / scope] The upgrade lines use the same `limit: 20` budget as new runs (`server.mjs:2858`, `insights.mjs:369`). Example: 100 old `v: 1` lines (sorted by slug, oldest first) take about 5 ticks. During those ticks a run that just finished is `deferred`, so its first line and its "N new runs" log line come later. This is not wrong data, but the Decisions (line 35) and the docs step 12 should say it. Another option: count the budget of upgrades apart, or check the changed runs first.
- [Docs] `docs/plans-dashboard.md:547` says "Run it again at any time: it adds only the runs that changed." After this plan the command also upgrades the old lines. Step 12 changes line 543 but not line 547. Add it to step 12.
- [Order of steps for the owner] When the owner runs `--migrate` before the restart, the old running dashboard reads the new `v: 2` lines. Its `insightsRuns()` (`insights.mjs:224`, `line.v !== 1`) leaves them out, so its Insights page loses almost all runs until the restart. The Breaking changes section says this (line 105). But the Open-items text (line 47) and the changelog summary (step 13) give `--migrate` as an option and do not say "restart first". Say "after the restart" in both.
- [Harness constraints wrong] Line 175 says "The watcher's own upgrade (the ticks) is not run in the suite (`DASH_WATCH_MS=0`)". `apps/dashboard/test/watcher.test.mjs:1480` runs the real watcher ticks against the ledger. That test still passes, because its lines are `v: 2` and later ticks add nothing. But a watcher-level upgrade test is possible there: write a `v: 1` line with the real `src` and wait for the `v: 2` line. Correct the sentence, or add that test.
- [Test detail] The `syncLedger` upgrade test (line 151) needs a `v: 1` line whose `src` is the same as the files on disk. `sameSrc()` (`insights.mjs:308`) compares `logMtimeMs` exactly, and that is a float. Tell the implementer to build `src` from `statSync()` of the files after `putRun()`, not to type it by hand.
- [Test name] The plan changes the `insightsRuns` test (`insights.test.mjs:788`, "v 1 lines only…"). That test has a `v: 2` line `run-c` today, and the test expects it to be left out (line 797, line 800). The plan says that this case changes. Also rename the test, because it no longer keeps "v 1 lines only".

### Checked and correct (no change needed)

- Step 4: the upgrade logic. `old = !!prev && !((prev.v ?? 0) >= LINE_V)` skips the "unchanged" short-cut only for old lines. The `failed` short-cut stays (`insights.mjs:367`). The budget check (`:369`) still counts upgrades through `made++`. `reuse` (`:375`) is true for the same log, so the log is not read. `runRecord()` reuses `USAGE_FIELDS` (`:126-128`), and `CARRIED` (`:130`) keeps outcome, mode, PR and launched from the old line. `upgraded` is counted only when `old && sameSrc(prev.src, src)`. A `v: 1` line with a changed report counts as `added`. The test "three v1 runs, limit 2 → upgraded 2, deferred 1" follows from the sorted names (`:356`).
- Rounds and findings regexes against the real lines: the round lines `- Round <n>, Claude…`, `- Round <n> — Claude…`, `- Round <n> Claude…`, `- Round <n>: …` and `- Round <n> (…` all match `/^\s*[-*]\s+\**Round (\d+)\b/`. The single round line with no bullet is in a PR body or a browser-test block, and those are not read. The finding lines `- F<n>.`, `- F<n> (codex).`, `- F<n>. (codex)`, `- F<n> (security).` and `- F<n> (browser test).` match the findings regex. The PR-body shapes (`- F<n> fixed —`, `- F<n>:`) do not match, and they are not in `<slug>.md` review sections. The state rule (the last ` — ` part that starts with fixed, deferred or decided) gives the right state for the real lines, also when the state is followed by `in round 2 (…)` or `(by the plan: …)`. Dedup by number is right: `/skill-4-verify` keeps a repeated finding's `F<n>` and numbers new Codex findings after the last one (`.claude/skills/skill-4-verify/SKILL.md:53`, `:173`). In every report, `## Verification` comes before `## Code review`, so the copy in Code review wins.
- Section headings: every finished report has exactly `## Verification`, `## Code review` and `## Test review`. A `- Round 3 …` line is under `## Browser test`, so the section rule is needed and right.
- `CARRIED`: a null value keeps the value of the previous line. This is the same pattern as outcome and PR (`insights.mjs:38`, `:130`). An upgraded `v: 1` line has no quality keys, so `previous[k] != null` is false and nothing wrong is carried.
- `insightsRuns()`, `RUN_FIELDS`, `server.mjs:48`, `:727-733`: no server change is needed. The cache key (the size and change time of the run log, `:729`) sees the appended lines. The watcher reads only `added`, `errors` and `busy` (`server.mjs:2862-2867`).
- Consumers: `grep` finds `insights.jsonl`, `syncLedger`, `readLedger` and `insightsRuns` only in `server.mjs`, `insights.mjs` and the three tests (`insights.test.mjs`, `dashboard.test.mjs`, `watcher.test.mjs`). The watcher test is not affected (see above).
- Page: `insEmpty` (`app.js:6792`), the `panel(cls, title, body, extra)` helper (`:6897`), `.inshb` (`app.css:1038-1042`), `.insnote` (`:1053`), `.insnone` (`:1032`), `--warn` and `--bad` in both themes (`:6`, `:13`), and the 900 px rule with `w4` (`:1058-1059`) all exist. The insights math block markers and the `insMath()` return list exist (`dashboard.test.mjs:2452-2456`). `insRun()` (`:2459`) has no `rounds` key, so the "run without the field" case works. Both test files use `node:assert/strict`, so a missing key (`undefined`) fails against `null`.
- Plan 3 (context only) has `insHidden`, the Waiting for you (`w7`) + Scout panels, and the bullet "the quality panels are not on the page yet" (`.plans/20261130-100004-insights-more-panels.md:153-159`).
- Parent plan §4 (`.plans/20261126-113131-plans-insights-parent.md:35-39`) and `docs/roadmap.md:37` agree with the plan. The plan takes no open decision.
- "How to verify": every command exists (`npm test`, `node --test <file>`, `.claude/scripts/changelog-validate.mjs`). Each grep fails before the work is done.
- Every test fails without its feature: the `r.v === 2` assertion, the quality cases, the old cost that the upgrade keeps (proof that the log is not parsed), `upgraded:` in the `--migrate` output, the `v: 2` run in `/api/insights` (left out today by `insights.mjs:224`), the markup and CSS asserts.

### Edge cases the plan should address

- The Revert line with notes (see the blocking issue). One test for each variant.
- New runs wait behind the upgrade budget during the first ticks after the restart (see Non-blocking).
- `--migrate` before the restart empties the Insights page of the old dashboard until the restart.
- A report with a finding line but no round line: `findings` counts and `rounds` is null. This follows from step 2, but no test covers it. Add one assertion.
- A findings state word in upper case (`FIXED`, `Deferred`): the `i` flag covers it. One assertion keeps it covered.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (plan 3 symbols only in plan 3, as the plan says)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; `watcher.test.mjs` is not affected)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the existing access cases stay)
- [x] Restart after dashboard changes respected (wording: restart before `--migrate`)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (`docs/plans-dashboard.md:547` is not updated)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-130005-insights-quality-panels.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 2, replace the Revert regex with one that accepts an optional "(…)" note after each count and any text after the word "invalid", for example /^\s*Revert checks: (\d+) killed(?:\s*\([^)\n]*\))?, (\d+) survived(?:\s*\([^)\n]*\))?, (\d+) invalid\b/. Change the Revert rule in "Decisions taken for the owner" (the line rules bullet) to match. Add unit tests with made-up lines: a note after "killed", "(…)" after "invalid", and "; <n> not run …" after "invalid". (evidence: plan line 119; 5 finished run reports in .plans/auto-runs/ have such a line under ## Test review and give no match with the current regex)

SHOULD FIX:
1. Say in Decisions and in the docs step that upgrades use the same 20-line budget per tick as new runs, so a new run can wait a few ticks after the restart. Or give the upgrades their own budget. (evidence: apps/dashboard/server.mjs:2858, apps/dashboard/insights.mjs:369)
2. In step 12, also change docs/plans-dashboard.md:547 ("it adds only the runs that changed") to name the upgrade of v: 1 lines. (evidence: docs/plans-dashboard.md:547)
3. In the Hard rules Open-items text and the changelog summary (step 13), say to run --migrate only after the restart. An old dashboard leaves out v: 2 lines. (evidence: apps/dashboard/insights.mjs:224)
4. Correct the Harness constraints line about the watcher: apps/dashboard/test/watcher.test.mjs:1480 runs real watcher ticks. Either add a watcher-level upgrade case there, or remove the claim. (evidence: plan line 175)
5. In the syncLedger upgrade test, say that the v: 1 line's src comes from statSync() of the files written by putRun(), because sameSrc() compares the float mtimes exactly. (evidence: apps/dashboard/insights.mjs:308)
6. Rename the test "insightsRuns: v 1 lines only…", because it keeps v 1 and v 2 lines after this plan. (evidence: apps/dashboard/test/insights.test.mjs:788)

ADD THESE EDGE CASES:
- A report with a finding line but no round line: findings counted, rounds null.
- A state word in upper case or mixed case (FIXED, Deferred) gives the right state.
- The Revert line variants listed in BLOCKING 1.

Do not change anything the validation did not flag.
```
