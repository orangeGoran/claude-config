**Validation round:** 2

## Plan validation: 20261130-130005-insights-quality-panels.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round 1 fixes landed correctly and broke nothing. The parse rules, the upgrade logic in `syncLedger()`, the wiring and the test claims match the code on `main`. I found no blocking issue. Four small gaps remain: a zero-width bar rule, a fenced-block test case, a missing helper name in the file lists, and an unclear dry-run test order.

### Round 1 fixes: check

- F1 Revert regex: step 2 (plan:122) and the Decisions line rules (plan:42) allow a `(…)` note after each count and any text after `invalid`. I turned the regex into an ERE and ran it with `grep -rL` over `.plans/auto-runs/`: every report that has a `Revert checks:` line matches. The files that do not match have no Revert line at all (decision sheets, review-round files, and one run that has not finished). Each Revert line in a run report comes after a `## Test review` heading, with no other `## ` heading in between. The made-up test cases are at plan:154. Landed.
- F2 gone log: the Goal (plan:9), a Decision (plan:38), docs step 12, the release note in step 13, and a test (plan:157) all match `syncLedger()`. It finds runs only through `readdirSync(dir).filter((n) => n.endsWith('.log') …)` (`apps/dashboard/insights.mjs:356`). Landed.
- F3 Round 0: the regex `Round ([1-9]\d*)` at plan:120 and a test at plan:154. Landed.
- F5 shared budget: the Decision at plan:39 and docs step 12. `if (made >= limit || bytes >= maxBytes)` runs after the unchanged check (`insights.mjs:367-369`), so upgrades use the 20-line budget, as the plan says. The limit test at plan:156 (`upgraded: 2`, `deferred: 1`) is right for that order. Landed.
- F6 docs line: step 12 changes the `--migrate` sentence. It exists word for word at `docs/plans-dashboard.md:547`, and the "A new line comes only when…" sentence is at `:543`. Landed.
- F7 restart first: the Decision at plan:40, Hard rules at plan:50, and the release note in step 13. Landed.
- F8 harness note: plan:180 names `watcher.test.mjs`. That file's ledger test (`apps/dashboard/test/watcher.test.mjs:1480-1506`) checks only the cost, the outcome and the line count, so `v: 2` lines do not break it. Landed.
- F9 statSync src: plan:155. This is needed because `sameSrc()` compares the change times exactly (`insights.mjs:308-309`). Landed.
- F10 test rename: Affected files (plan:88) names the new title. The old title is at `apps/dashboard/test/insights.test.mjs:788`. Landed.

### Claims checked against the repo

- `reportFields()` :57, `runRecord()` :125 (writes `v: 1` at :132; reuse at :126-128; `CARRIED` at :38 and :130), `parseLedger()` :141 (needs only `v != null`), `insightsRuns()` :221 (`line.v !== 1` at :224; `RUN_FIELDS` at :212), `syncLedger()` :329 (`out` at :348; unchanged check at :367; reuse at :375; `out.added++` at :396), `main()` :454-455. All match the Context section.
- Step 4 logic: `old = !!prev && !((prev.v ?? 0) >= LINE_V)` skips the unchanged shortcut only for old lines. The log is reused at :375, so there is no log read and no byte count. The live check at :374 still runs. `upgraded` is counted only when the `src` did not change. A future `v: 3` line is not "old", and `insightsRuns()` still leaves it out. This is correct.
- Consumers of the changed symbols: `server.mjs:48` imports `syncLedger` and `insightsRuns`. `server.mjs:2857-2863` reads only `busy`, `added` and `errors`. The tests that write `v: 1` lines by hand are `insights.test.mjs:205-207` (readLedger only) and `:410` (project `demo-old`, which is not in `projects`), plus `dashboard.test.mjs:2384` (`/api/insights`; these runs have no `.log`, so no upgrade happens). The Breaking changes section lists all of these.
- Page: the `// --- insights math ---` block (`app.js:5276`–`5493`), `insEmpty` :6792, `insPhasePanel()` :6838 (`max = ph[0].cost || 1`), `renderInsights()` :6865, and the local `panel(cls, title, body, extra)` :6897 all exist. `insHidden`, `insDur()` and the `w7`/`w5` pairs come from plan 3 (`.plans/20261130-100004-insights-more-panels.md:46-48,153-154`), and step 1 checks them again on the merged main.
- CSS: `.inshb .bar i` (`app.css:1041`), `--warn`/`--bad` in both themes (:6, :13), `.inspanel.w4` (:1028), and the 900 px rule (:1058-1059) exist. `.inshb.warn .bar i` is more specific than `.inshb .bar i`, so the colour wins.
- Test helpers: `reportOf()` :68, `putRun()` :97, `world()` :88, `project()` :92, `opts()` :101, `lines()` :85, and `assert.equal(r.v, 1)` :107 exist. `insMath()` (`dashboard.test.mjs:2452`), `INS_NOW` :2457, `insRun()` :2459, the `/api/insights` test :2335 and the markup test :2676 exist.
- Skill formats: `Revert checks: <k> killed, <s> survived, <i> invalid.` is in both test-review SKILL.md files at :79. The `F<n>. file:line — one-line gist — fixed | deferred | decided (<by whom>)` format is at `.claude/skills/skill-4-verify/SKILL.md:173`. `/skill-auto-pipeline` copies these under `## Test review` (:71) and under `## Verification`/`## Code review` (:75). In the real run reports, the section headings are exactly `## Verification`, `## Code review` and `## Test review`, and every finished run report has at least one `- Round [1-9]` line. A `- Round 3 (…)` line exists only under `## Browser test`, and the section rule leaves it out. Finding lines without the `.` (for example `- F4 \`app.js\` …` or `- F1 fixed — …`) appear only in `-pr-body.md` files, which have no `.log` and are never read.
- Env vars for the browser test (`QA_REPORTS_PORT`, `DASH_NO_SUMMARY`, `DASH_PORT`, `DASH_WATCH_MS`, `DASH_NO_OPEN`) exist in `server.mjs`. The 60-second Insights reload exists (`app.js:6773`).
- Changelog: `kind: added`, `audience: internal`, `scope: dashboard` match the plan 1 and plan 2 entries (`changelog.d/20261126-insights-ledger.yaml:1-3`). `.claude/scripts/changelog-validate.mjs` exists.
- Parent and roadmap: the parent's plan 4 entry (`.plans/20261126-113131-plans-insights-parent.md:35-39`) already records the v2 decision and has no open decisions. The roadmap has no open decision at the repo level (`docs/roadmap.md:43-45`). The roadmap line :37 says "plan 4 (quality panels) is not written yet", and step 12 replaces it.
- Not verified: the preview page's `outcomes()` markup. That preview is outside the repo (plan 3 names `2026-11-26-plans-insights-preview.html`). It affects only the look, not the logic.

### Blocking issues

None.

### Non-blocking concerns

- [Edge cases] Zero totals in the Findings and Revert bars. Step 8 sets the bar width only for `insRoundPanel()` (`n / max`). Real reports contain `0 killed, 0 survived, 0 invalid`, and a clean review gives findings of all 0. With `have > 0`, the bars then divide by 0 and get a `NaN%` width. Evidence: plan:135-136, and `insPhasePanel()` uses `max || 1` at `app.js:6840`. Suggestion: say "bar width `n / (max || 1)`" for all three panels, and add the all-zero case to the browser test data.
- [Tests] In every real run report, the Revert line sits inside a fenced code block under `## Test review` (a ``` line comes before it). The regex accepts that, but no test uses the real shape. Also, a `## ` line inside a fence would split the sections. Suggestion: give `qualityReport()` a case with the Revert line inside a ``` block, and decide whether lines inside a fence can split sections. Either "no" (track the fence), or write down that the parser does not track fences.
- [Template gaps] `insQualityNone()` (step 8, plan:133) is not in Affected files (plan:86), not in the Mirror list (plan:77) and not in the Wiring table (plan:101). Suggestion: add it to the app.js line in Affected files.
- [Tests] The test at plan:155 says "with `dryRun` → `upgraded: 1` and no line written", after a real call that already upgraded the line. The order is unclear: after the real call, a dry run gives `unchanged: 1`. Suggestion: run the dry run first, on the fresh `v: 1` ledger, then the real call, then the second call.
- [Estimates vs measurements] plan:42 says "5 of the finished real reports have such notes", but Context (plan:28) gives no command for the Revert count. I counted 5 run reports with a note, so the number is right. Suggestion: add the grep that measured it next to the other commands at plan:28.
- [Steps] Step 2 (four parse rules) and step 12 (three files, about ten edits) are longer than 2–5 minutes. Suggestion: split each into sub-steps with a test run between them.

### Edge cases the plan should address

- A run with `have > 0` but all counts 0 (a clean review, or 0/0/0 revert checks). The bars must show 0 width, not `NaN%` (see above).
- A Revert line inside a ``` fence under `## Test review`. This is the real shape, so it needs a test.
- A report that copies the `## Summary for the PR` heading itself under `## Test review`. The Revert line would then fall into a section named "Summary for the PR" and give null. Today's reports do not do this. Write down the behaviour, or also accept that section.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (plan 3 names re-checked by step 1)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered); `insQualityNone()` is not listed, a minor gap
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; the existing access cases stay)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source yet)
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-130005-insights-quality-panels.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In step 8, give all three panel functions the bar width n / (max || 1), so a run set whose counts are all 0 (a clean review, or "0 killed, 0 survived, 0 invalid", which real reports have) draws 0-width bars, not NaN%. Add that case to the Browser test data. (evidence: plan step 8; apps/dashboard/page/app.js:6840 insPhasePanel uses `|| 1`)
2. In Tests, add a qualityReport case where the Revert line is inside a ``` fenced block under "## Test review" (the shape of every real run report). Say in step 2 whether a "## " line inside a fence splits a section. (evidence: real run reports put the summary in a fence; plan step 2)
3. Add insQualityNone() to the app.js line of Affected files and to the Mirror list. (evidence: plan step 8 vs Affected files)
4. In the "syncLedger upgrade" test, run the dryRun call first on the fresh v: 1 ledger, then the real call, then the second call (unchanged: 1). (evidence: plan Tests, syncLedger upgrade bullet)
5. Add the grep that counted "5 of the finished real reports have such notes" to the commands in Context. (evidence: plan Decisions "The line rules" vs Context commands)
6. Split step 2 and step 12 into sub-steps of 2 to 5 minutes, with a test run between the parse sub-steps.

ADD THESE EDGE CASES:
- Runs with data where every count is 0: bars of 0 width and no Revert note.
- A Revert line inside a fenced code block under ## Test review.
- A report that copies the "## Summary for the PR" heading under ## Test review: say what the parser does (null, or also accept that section).

Do not change anything the validation did not flag.
```
