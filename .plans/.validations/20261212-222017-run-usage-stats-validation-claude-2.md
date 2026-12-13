**Validation round:** 2

## Plan validation: 20261212-222017-run-usage-stats.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The round-1 fixes are in the plan, and the references I checked match the code: the run-usage exports, `usageFields()` and `reportFields()`, `INSIGHTS_NEEDS`, `LAUNCH_NEEDS`, the `/api/report` row, `loadLog()`, the `renderDetail()` branches, the archived `run: null` row, the report header lines, the Codex prompt texts and the allow rules. I found no blocking issue. Seven small gaps remain. The main one: the page Markdown renderer does not honor `\|`, so the planned `cell()` escape gives a broken table row in the pane, and its unit test passes anyway.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / test quality] The `cell()` escape (`|` → `\|`) that Step 3 copies from run-usage breaks the table in the pane. The page renderer splits each row on every `|` and does not honor a backslash before it — `apps/dashboard/page/js/markdown.js:116` (`.split('|')`), `.claude/scripts/run-usage.mjs:577` (`cell()`). A file path with `|` gets an extra column in the pane, and the Tests bullet "a `|` in a file path is escaped" passes without a correct render. Suggestion: in `formatRunStats()`, replace `|` in a cell with a character that the renderer keeps (for example `¦`). Have the test check that each table row has the same cell count after `split('|')`, as `md()` splits it.
- [Consistency] The null rule of `sessionMin` is different in two places. Step 1 says "null when none has a wall". The decision "Two total times" says it is "the `minutes` value of the insights run log", but that value becomes null when **any** timed row has a null wall (`addNull`) — `apps/dashboard/features/insights/ledger.mjs:151`, `:44`. Suggestion: pick one rule, write it in Step 1 and the decision, and add a test row with one null wall.
- [Edge / format] Result lines without `model_usage_since_last_result` give `usage: null` (`run-usage.mjs:139`, `sumModelUsage`). Then `claude.tokens` is null while `results.length > 0`, as in `usageFields()` (`ledger.mjs:137-142`). Step 3 does not say how the Totals line prints this case. Suggestion: print `Claude tokens: n/a (the result lines have no usage)` and add one `formatRunStats` test.
- [Edge / data] The Claude total comes from the result lines (`model_usage_since_last_result`), but the step rows come from the assistant usage (`phaseRows`). Their sums do not have to match, and the owner can read the difference as a bug. Suggestion: add one Notes line: "the step rows count the assistant turns; the total comes from the result lines; the two can differ".
- [Edge / Codex] Step 2 takes `payload.info.total_token_usage` of the **last** `token_count` event. Codex can write a `token_count` event with `info: null` (a rate-limit-only event). The session files I checked have none (grep `"info":null` in `~/.codex/sessions/2026/12/12/`: no match), so this is not verified for older Codex versions. Suggestion: take the last `token_count` event whose `info.total_token_usage` is an object.
- [Test harness] The route test writes a report and a log into the `.plans/auto-runs/` of the shared server's repo, but it cleans up only `<test home>/.codex`. The shared server registers the project `demo` with the plan `demo-plan` (`apps/dashboard/test/dashboard-helpers.mjs:286-288`). A slug of `demo-plan`, or files that stay behind, change the run state that later tests in the file read. Suggestion: use a slug with no plan file (for example `20261120-100000-usage-demo`), remove both files in the same `finally`, and query `project=demo`, not `demo-api`. Hard rules says `demo-api` for the tests, but the shared server has only `demo`.
- [Scope / ticket] Ticket #243 "Missing" item 2 ("Tokens per phase in the ledger line") is not done: decision A keeps the ledger as it is. This is fine, but the plan does not say that the ticket stays open for item 2. The PR can close #243 by mistake. Suggestion: in Context, write that item 2 stays open (approach C) and that the PR uses `Refs #243`, not `Closes #243`. Evidence: `gh issue view 243`, "Missing" list.
- [Test data] The unit-test builders copied from `insights.test.mjs` (`init`, `asst`, `skill`, `result`, at `apps/dashboard/features/insights/insights.test.mjs:24-31`) have no builder for a user line with a `tool_result`. The top-files test needs one: `topInputs()` reads `ev.inputs` from `userInputs()` (`run-usage.mjs:82-90`, `:160`). Suggestion: name the extra builder in Tests: a `user` line with `[{ type: 'tool_result', tool_use_id, content: 'x'.repeat(n) }]`, and an `asst` line with the matching `Read` tool_use.
- [Performance, info] The route parses synchronously in the server event loop: `parseLog` over a log of tens of MB, plus a whole-file read of each kept Codex file. This happens at the first view and once every 5 minutes while the pane is open (`page/js/shell/state-poll.js:118`). The insights ledger does the same kind of parse, so this matches an existing pattern. Only note it in the plan if you think it matters.

### Edge cases the plan should address

- A run log that something writes again after the run ends (for example a later follow-up turn) moves `logMtimeMs` forward. Run time and the Codex window then grow. I did not check whether any dashboard path appends to `.plans/auto-runs/<slug>.log` after the run; a grep for the writers of that file would prove it. The Notes line about pauses partly covers this.
- A log with assistant lines but no result line (a crashed session) gives `claude: null`. The step tokens that `phaseRows` could still compute are lost. This mirrors `usageFields()`, so it is acceptable, but the pane text `(no finished session in the run log yet)` should not suggest that the run is still working.
- When `claude` is null and only Codex sessions match, Step 1 does not say whether `steps` and `topFiles` are empty or skipped. Say "empty" so that `formatRunStats` shows `No file reads in the main sessions.`
- The e2e test has a midnight edge. The test must use the local date of the session timestamp as the day folder and a Launched time just before now. Otherwise it can fail when it runs near midnight.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (paths such as `test/dashboard-helpers.mjs` and `test/features.test.mjs` are relative to `apps/dashboard/`)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `INSIGHTS_NEEDS` only in `features/insights/routes.mjs:2` and `features/index.mjs:11,32`; no test lists it)
- [x] Wiring & registration matches the code (`text` and `safeName` are in `LAUNCH_NEEDS`, `features/launch/routes.mjs:22`; `/api/run-usage` is a new path)
- [x] Scope stays inside the goal; no open decision is taken silently (`docs/roadmap.md` "Open decisions": none at the repo level)
- [x] Tests cover success / validation error / missing log; there is no auth (local dashboard, same as `/api/report`); the 500 test was rejected in round 1 (C9)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected (`## Insights run log` exists at `docs/plans-dashboard.md:1002`)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` at `.claude/settings.json:38`, `Bash(grep *)` at `:25`; the browser-test server matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` in `RUN_EXTRA_ALLOW`, `.claude/scripts/auto-pipeline.sh:81`; no deny rule matches)

```
Update the plan at .plans/20261212-222017-run-usage-stats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Step 3, do not escape "|" as "\|" in table cells: the page renderer splits rows on every "|" (apps/dashboard/page/js/markdown.js:116). Replace "|" in a cell with a character that the renderer keeps (for example "¦"). Change the formatRunStats test so that each table row has the same number of cells after split('|').
2. Use one null rule for sessionMin in Step 1 and in the decision "Two total times". Either "null when any timed row has a null wall" (the addNull rule of usageFields(), ledger.mjs:151) or "null when no row has a wall". Add a test row with one null wall.
3. In Step 3, say what the Totals line shows when result lines exist but none has model_usage_since_last_result (claude.tokens null): "Claude tokens: n/a (the result lines have no usage)". Add a test.
4. Add a Notes line: the step rows count the assistant turns, the Claude total comes from the result lines, and the two can differ.
5. In Step 2, take the last token_count event whose payload.info.total_token_usage is an object (skip events with info null).
6. In the route test, use a slug with no plan file, query project=demo (the project of the shared server, apps/dashboard/test/dashboard-helpers.mjs:288), and remove the written report and log in the same finally as the .codex folder.
7. In Context, say that ticket #243 item 2 (tokens per phase in the ledger line) stays open, and that the PR refers to #243 without closing it.
8. In Tests, name the extra log builder for the top-files test: a user line with a tool_result block (content of known length) and an assistant line with the matching Read tool_use.

ADD THESE EDGE CASES:
- A Codex-only result (claude null): steps and topFiles are empty, and the pane shows "No file reads in the main sessions."
- A log written to again after the run ends moves logMtimeMs forward and grows the run time and the Codex window (say it in Notes, or check whether any path appends to the run log).
- The e2e test uses the local date of the session timestamp as the day folder and a Launched time just before now, so it does not fail near midnight.

Do not change anything the validation did not flag.
```
