## Plan validation (codex): 20261223-150046-epic-data.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data contract] The group filter cannot identify which tickets of a cross-group epic belong to the requested group. The response gives groups for the epic and loose tickets, but not for tickets inside an epic; `epicsText()` receives only that response. — [.plans/20261223-150046-epic-data.md:112](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:112), [.plans/20261223-150046-epic-data.md:200](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:200) — A cross-group filter can omit the wrong tickets or show tickets from another group. Add ticket group membership to the response, or specify another source available to the formatter, and test the resulting counts and rows.

- [Failure handling] The first PR-list read can fail while still setting `at`. `refreshPrList()` keeps the empty list and records an error, but the route only checks whether `at` exists. — [gh-lists.mjs:65](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:65), [gh-lists.mjs:80](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:80), [.plans/20261223-150046-epic-data.md:192](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:192) — A plan with an open PR can be reported as not started, contrary to rule 16, and subsequent requests treat the failed read as complete. Represent an unsuccessful PR read as unknown or return a safe error, retain a way to retry, and test failure followed by recovery.

- [Security and error handling] The plan saves `ghProblem()` output for the API and text, and does not specify redaction for the route’s catch log. `ghProblem()` can return the first line of raw command stderr. — [gh-lists.mjs:20](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:20), [gh-lists.mjs:26](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:26), [.plans/20261223-150046-epic-data.md:185](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:185), [.plans/20261223-150046-epic-data.md:192](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:192) — Internal messages or URL queries can reach the response, cache, or log. Specify safe error mappings and redaction before storage or logging; test that credentials and URL queries do not appear in any output.

- [Tests and project rules] The planned behavioral tests are all under `features/epics/`; the only changed test in `apps/dashboard/test/` checks feature uses. The root rule requires a logic-change test in the app’s `test/` folder or root `test/`. — [AGENTS.md:14](/Users/gorantubic/Workspace/claude-config/AGENTS.md:14), [.plans/20261223-150046-epic-data.md:133](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:133) — Add a meaningful behavior test in an allowed location and include it in the scoped verification commands.

- [Verification] Neither fake executes the jq filters, and the proposed hand checks run only after merge. The command can print cached errors or “not read yet” while exiting successfully, so running it alone does not establish that both filters work. — [.plans/20261223-150046-epic-data.md:243](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:243), [.plans/20261223-150046-epic-data.md:266](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:266) — Add a pre-merge, failure-sensitive check of both real filters against representative fixture data, without authenticated requests.

### Non-blocking concerns

- [Freshness] The parent mark contains only counts and the parent’s update time. It does not by itself prove that every child field is current when those values remain unchanged. The six-hour fallback can therefore affect more than the title of a closed ticket. — [.plans/20261223-150046-epic-data.md:53](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:53), [.plans/20261223-150046-epic-data.md:184](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:184) — Document the actual freshness limit and expose the sub-issue read age, or use a reliable change signal.

- [Release note] The plan specifies `audience: internal` for a new command and API. The changelog guide reserves that audience for changes with no user-visible effect. — [.plans/20261223-150046-epic-data.md:205](/Users/gorantubic/Workspace/claude-config/.plans/20261223-150046-epic-data.md:205), [changelog.d/README.md:40](/Users/gorantubic/Workspace/claude-config/changelog.d/README.md:40) — Reassess the audience against the intended users.

### Edge cases the plan should address

- A parent’s mark returns to its previously saved value after a failed sub-issue read — an error must still cause a retry.
- A child’s title, exclusion marker, or closing reason changes without a change to the parent mark — the displayed facts and their age must remain honest.
- A group filter selects an epic shared by two groups — ticket rows and counts must agree with the selected scope.
- A first PR read fails, then succeeds — the response must show uncertainty until it can classify the plan.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

The review was read-only. The GitHub response fields and jq filters were **not verified**; a fixture-based execution of the actual filters would verify their processing without accessing a service.

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-150046-epic-data.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make group membership available for every ticket inside an epic, or specify another source available to epicsText(), so a group filter can select the right tickets and calculate matching counts. Add a cross-group filtering test. (evidence: .plans/20261223-150046-epic-data.md:112, .plans/20261223-150046-epic-data.md:200)
2. Handle a failed first PR-list read as unknown or as a safe error, and retain a way to retry it. Add a failure-then-recovery test; refreshPrList() sets at even when it keeps an empty list after failure. (evidence: apps/dashboard/routes/gh-lists.mjs:65, apps/dashboard/routes/gh-lists.mjs:80, .plans/20261223-150046-epic-data.md:192)
3. Specify safe error mappings and redaction before GitHub errors are cached, logged, or returned, and redact the route catch log. Test that credentials and URL queries never appear in these outputs. ghProblem() can return raw stderr. (evidence: apps/dashboard/routes/gh-lists.mjs:20, apps/dashboard/routes/gh-lists.mjs:26, .plans/20261223-150046-epic-data.md:185, .plans/20261223-150046-epic-data.md:192)
4. Add a meaningful behavior test under apps/dashboard/test/ or root test/, and include it in the scoped verification commands, as the root logic-test rule requires. (evidence: AGENTS.md:14, .plans/20261223-150046-epic-data.md:133)
5. Add a pre-merge, failure-sensitive check of both actual jq filters using representative fixtures and no authenticated requests. The current fake does not execute jq, and the post-merge command can succeed while displaying a read error. (evidence: .plans/20261223-150046-epic-data.md:243, .plans/20261223-150046-epic-data.md:266)

SHOULD FIX:
1. Document the freshness limit for child fields when the parent mark does not change, and expose the sub-issue read age or use a reliable change signal. (evidence: .plans/20261223-150046-epic-data.md:53, .plans/20261223-150046-epic-data.md:184)
2. Reassess the changelog audience for the new command and API against the intended users. (evidence: .plans/20261223-150046-epic-data.md:205, changelog.d/README.md:40)

ADD THESE EDGE CASES:
- A parent mark returns to its saved value after a failed sub-issue read; the error still triggers a retry.
- A child title, exclusion marker, or closing reason changes without changing the parent mark.
- A group filter selects an epic shared by two groups; rows and counts agree with the selected scope.
- The first PR read fails and later succeeds; the plan remains unknown until it can be classified.

Do not change anything the validation did not flag.
```