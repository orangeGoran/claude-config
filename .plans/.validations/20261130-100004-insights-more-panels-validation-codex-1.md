## Plan validation (codex): 20261130-100004-insights-more-panels.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Project rules] The plan says the new panels ignore the header project picker — [apps/dashboard/AGENTS.md:5](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:5) requires views that list plans or run counts to apply `scopeHas(projScope, project, state)` — the proposed panels can show projects outside the selected scope — update the Insights filtering and tests to respect the picker as well as the chips.
- [Data accuracy] Launch to PR uses `ended − launched` as the PR-opening time — [apps/dashboard/insights.mjs:123](/Users/gorantubic/Workspace/claude-config/apps/dashboard/insights.mjs:123) and [apps/dashboard/insights.mjs:134](/Users/gorantubic/Workspace/claude-config/apps/dashboard/insights.mjs:134) show that `ended` is the log modification time and the PR can be carried from a previous record — resumed runs or later log changes can produce a materially wrong duration — use a trustworthy PR creation time or label this as a different measure and handle records without that time.
- [Integration] The proposed waiting-row handler calls `openSession(key)` expecting it to switch views, but [apps/dashboard/page/app.js:4989](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4989) returns immediately when that key is already selected — clicking the already-selected plan from Insights can leave the owner on Insights — explicitly switch to the Dashboard for this case and test it.
- [Refresh] The new PR panels read `plans`, but [apps/dashboard/page/app.js:4786](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4786) updates that array on state refresh while [apps/dashboard/page/app.js:4826](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:4826) redraws Insights only when project appearance changes — PR openings, merges and timestamp changes can remain stale until another redraw — redraw when the relevant plan state changes and test that refresh path.
- [Filtering] Scout can return configured projects that are not registered — [apps/dashboard/server.mjs:1769](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1769) — but Insights builds chips only from registered projects and run-log projects at [apps/dashboard/page/app.js:6711](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:6711) — a scout-only project has no chip and can remain visible when a group is selected — define how such projects enter the filter and test that case.

### Non-blocking concerns

- [Reference implementation] The preview is a QA artifact outside the repository, identified in [the parent plan:13](/Users/gorantubic/Workspace/claude-config/.plans/20261126-113131-plans-insights-parent.md:13). Its contents were not verified in this review. Reading that artifact within the review limits would be needed to confirm the proposed visual mirroring.
- [Integration] Adding `createdAt` to `PR_JQ` also adds it a second time to `WATCH_PR_JQ`, which already appends it at [apps/dashboard/server.mjs:2229](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2229). Remove the redundant watcher projection and check its tests.
- [Accuracy] PR data is limited to the newest 200 PRs and one PR per branch at [apps/dashboard/server.mjs:1866](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1866) and [apps/dashboard/server.mjs:1885](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1885). Qualify the coverage of PR-to-merge and waiting counts in the UI or documentation.
- [Period boundary] The proposed PR-to-merge filter follows the existing `> from, <= to` convention, but calendar spans end at the next day’s midnight at [apps/dashboard/page/app.js:5264](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/app.js:5264). A merge exactly at midnight can fall into the preceding period. Specify and test the boundary behavior.

### Edge cases the plan should address

- A waiting-row click for the plan already selected before opening Insights — the Dashboard must still open.
- A PR changes state during a state refresh — the waiting and speed panels must update without a chip or period click.
- A configured scout project has no registered project or run-log entry — project and group filters must have defined behavior.
- A run is resumed after opening a PR, or its log changes later — the displayed launch-to-PR duration must remain accurate.
- A PR merges exactly at a period boundary — it must appear in the intended period.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-100004-insights-more-panels.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make Insights views that list plans or run counts respect the header project picker as well as the Insights chips, and add tests for a single project and a group. (evidence: apps/dashboard/AGENTS.md:5; apps/dashboard/page/app.js:6800)
2. Replace ended − launched as the claimed PR-opening duration with a trustworthy PR creation time, or accurately label the available measure and handle records without a trustworthy PR time. Add a resumed-run test. (evidence: apps/dashboard/insights.mjs:123, apps/dashboard/insights.mjs:134)
3. Ensure a Waiting for you row opens the Dashboard even when its plan is already selected, and test that case. (evidence: apps/dashboard/page/app.js:4989)
4. Redraw the PR-dependent Insights panels when refreshed plan state changes, and test an opening or merge without another filter interaction. (evidence: apps/dashboard/page/app.js:4786, apps/dashboard/page/app.js:4826)
5. Define and implement filtering for scout-configured projects that have neither a registered project nor a run-log entry, including group selection, and test it. (evidence: apps/dashboard/server.mjs:1769, apps/dashboard/page/app.js:6711)

SHOULD FIX:
1. Verify the preview artifact before claiming that its visual patterns are mirrored, or mark those comparisons as unverified. (evidence: .plans/20261126-113131-plans-insights-parent.md:13)
2. Remove the duplicate createdAt projection from WATCH_PR_JQ after adding it to PR_JQ, and check the watcher tests. (evidence: apps/dashboard/server.mjs:2229)
3. Explain the newest-200-PR and one-PR-per-branch limits for the PR panels. (evidence: apps/dashboard/server.mjs:1866, apps/dashboard/server.mjs:1885)
4. Specify and test calendar period boundary behavior for PR merges. (evidence: apps/dashboard/page/app.js:5264)

ADD THESE EDGE CASES:
- A waiting-row click for the plan already selected before opening Insights.
- A PR changes state during a state refresh without a filter interaction.
- A scout-only project is present when a project or group is selected.
- A run resumes or its log changes after its PR opens.
- A PR merges exactly at a period boundary.

Do not change anything the validation did not flag.
```