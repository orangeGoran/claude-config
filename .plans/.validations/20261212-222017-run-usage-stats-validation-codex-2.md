## Plan validation (codex): 20261212-222017-run-usage-stats.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The Codex scan uses only the report’s current `Launched` time, but the run log retains sessions across relaunches and resumes of the same slug. The resulting Claude totals can cover earlier sessions while Codex totals omit them. — [plan:130](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:130); [plans-dashboard.md](/Users/gorantubic/Workspace/claude-config/docs/plans-dashboard.md) states that a relaunch or resume writes to the same log — Define how to associate Codex sessions with every launch represented in the log, or explicitly mark the Codex total as partial when earlier launch windows cannot be recovered, and test that case.

- [Correctness] The plan specifies escaping `|` in file paths as `\|`, but the dashboard renderer splits table rows on every `|`, including escaped ones. A valid filename containing `|` will shift the remaining values into the wrong columns. — [plan:131](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:131); [markdown.js:115](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/js/markdown.js:115) — Make the renderer handle escaped table delimiters or choose a representation it supports, and test the rendered cells.

- [Error handling] The cache treats a missing report as a supported input, but `runStatsText()` is only instructed to read both files; it does not say to treat a missing report as empty. A run with a log and no report can therefore return 500 instead of the planned Claude statistics and “not measured” Codex note. — [plan:127](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:127), [plan:131](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:131) — Specify that only an absent report becomes empty, preserve other read errors, and add route and unit coverage.

- [Privacy] The browser test calls for copying a finished run’s report and log into the test project, while the repository requires made-up test data. A real run log can contain private paths, prompts, and other sensitive content. — [plan:176](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:176); [AGENTS.md](/Users/gorantubic/Workspace/claude-config/AGENTS.md) — Use a fully synthetic report and log with known values for the browser comparison.

### Non-blocking concerns

- [Reference] Step 2 calls `realpathSync`, but the explicit filesystem imports in step 1 omit it. — [plan:122](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:122), [plan:130](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:130) — Add the import to the plan.
- [Tests] The proposed page checks inspect source text rather than exercising the rendered button and pane; they can pass when the behavior is broken. — [plan:160](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:160) — Add behavioral coverage for the pane and its plain-text fallback.
- [Verification] The Codex session-file format and the claimed prompt placement were not verified: the review’s read-only limits do not establish the contents of the owner’s session files. — [plan:34](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:34) — Verify those assumptions during implementation with sanitized representative fixtures.
- [Endpoint tests] The endpoint contract does not define 401, 403, or 404 responses, and the proposed end-to-end test does not cover them. The existing local-dashboard access model makes 401 and 403 inapplicable; clarify the intended response for an unknown route or resource and test the applicable contract. — [plan:72](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:72), [plan:159](/Users/gorantubic/Workspace/claude-config/.plans/20261212-222017-run-usage-stats.md:159)

### Edge cases the plan should address

- A report or log disappears between the existence check, stat, and read — a normal cleanup can race a request.
- A matched session has no token event alongside measured sessions in the same step — the row must show that its total is incomplete.
- A user switches or closes the pane while a usage request is in flight — the delayed response can otherwise paint into the newly opened pane. See [log.js:92](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/chat/log.js:92).
- A missing worktree or unreadable Codex directory — distinguish unavailable measurement from a confirmed zero-session result.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-222017-run-usage-stats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how Codex usage covers every launch represented in a log that is reused across relaunches and resumes, or explicitly mark the total partial when earlier launch windows cannot be recovered. Add a test for that case. (evidence: .plans/20261212-222017-run-usage-stats.md:130; docs/plans-dashboard.md, Insights run log)
2. Make the dashboard render file paths containing a pipe without splitting the table cell, and test the rendered cells. The current renderer splits every pipe, including an escaped pipe. (evidence: .plans/20261212-222017-run-usage-stats.md:131; apps/dashboard/page/js/markdown.js:115)
3. Specify that an absent report is treated as empty while other report read errors remain errors, and add unit and route coverage for a log with no report. (evidence: .plans/20261212-222017-run-usage-stats.md:127; .plans/20261212-222017-run-usage-stats.md:131)
4. Replace the copied finished run in the browser test with a fully synthetic report and log with known values. (evidence: .plans/20261212-222017-run-usage-stats.md:176; AGENTS.md, Test data)

SHOULD FIX:
1. Add realpathSync to the specified filesystem imports. (evidence: .plans/20261212-222017-run-usage-stats.md:122; .plans/20261212-222017-run-usage-stats.md:130)
2. Add behavioral coverage for the pane and its plain-text fallback instead of relying only on source-text checks. (evidence: .plans/20261212-222017-run-usage-stats.md:160)
3. Verify the Codex session format and prompt placement during implementation using sanitized representative fixtures; the validation could not verify the owner's session files. (evidence: .plans/20261212-222017-run-usage-stats.md:34)
4. Clarify and test the applicable endpoint response for unknown routes or resources, and state why 401 and 403 do not apply to the local access model. (evidence: .plans/20261212-222017-run-usage-stats.md:72; .plans/20261212-222017-run-usage-stats.md:159)

ADD THESE EDGE CASES:
- A report or log disappears between existence check, stat and read.
- Measured and unmeasured Codex sessions share a step; make the incomplete row total clear.
- The user switches or closes the pane while a usage request is in flight.
- The worktree or Codex directory is unavailable; distinguish unavailable measurement from zero sessions.

Do not change anything the validation did not flag.
```