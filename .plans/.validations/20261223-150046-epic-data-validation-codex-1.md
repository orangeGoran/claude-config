## Plan validation (codex): 20261223-150046-epic-data.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] `planState()` receives a raw plan from `fullState()`, but `slotWaiting()` requires `hasPipeline` on that object. The raw plan does not contain it; the enclosing project does — `apps/dashboard/page/js/slot-wait.js:19`, `apps/dashboard/routes/project-state.mjs:31`, `apps/dashboard/routes/project-runs.mjs:304` — held and ready plans can be reported as merely “not started,” losing their actual reason — pass the project’s `hasPipeline` into the helper’s input and test with the real state shape.
- [Incomplete data] A parent with `total > 0` and a successful but incomplete sub-issue read can have an empty `rows` array, or rows containing only excluded questions. It is then neither an epic nor unread, and can appear as a loose ticket even though inaccessible sub-issues may make it an epic — `.plans/20261223-150046-epic-data.md:58`, `.plans/20261223-150046-epic-data.md:78`, `.plans/20261223-150046-epic-data.md:170` — represent incomplete classification explicitly, exclude it from loose tickets, and show the missing count.
- [Incomplete data] The unread rule counts every parent with `total > 0` and no saved rows, but the reader deliberately never reads skipped PO or sprint issues — `.plans/20261223-150046-epic-data.md:170`, `.plans/20261223-150046-epic-data.md:178` — such issues can remain in the unread count forever — exclude skipped parents and test that case.
- [Error handling] The plan requires a failed parent read to show its error and last good read time, but the failure step does not explicitly set the parent’s `error`, and the CLI text step prints errors only for repos — `.plans/20261223-150046-epic-data.md:81`, `.plans/20261223-150046-epic-data.md:179`, `.plans/20261223-150046-epic-data.md:192` — stale epic facts can appear without their read failure — persist and clear parent errors and print the parent error with its last good age, including when it has never been read.
- [Movement] The plan uses `fullState()` for `run.startedAt`, but archived plan rows deliberately have `run: null` — `apps/dashboard/routes/project-runs.mjs:381`, `.plans/20261223-150046-epic-data.md:79` — a finished plan’s run start can disappear from the epic’s last movement — specify a source for archived run times or explicitly carry them into the view, and test an archived plan whose run is the newest movement.
- [Endpoint tests] The new endpoint relies on the shared cross-site access check, but its end-to-end cases cover only success and an internal error — `apps/dashboard/server.mjs:689`, `.plans/20261223-150046-epic-data.md:226` — the planned tests do not prove that a cross-site request to this endpoint is refused — add a real-server 403 test. A validation-error or resource-specific 404 case is not applicable to this parameterless GET endpoint.

### Non-blocking concerns

- [Freshness] The top-level `at` is the oldest repo-list read, while unchanged sub-issue rows can be six hours old — `.plans/20261223-150046-epic-data.md:105`, `.plans/20261223-150046-epic-data.md:178` — make the CLI’s age wording distinguish the list age from each epic’s sub-issue age.
- [Verification] The measured GitHub call counts and the two jq filters are not verified by this read-only review — `.plans/20261223-150046-epic-data.md:47`, `.plans/20261223-150046-epic-data.md:234` — the planned post-merge real-repo check can verify the filters; record the observed call counts separately if they are used as a guarantee.

### Edge cases the plan should address

- A parent read returns fewer rows than `total`, with no readable tickets or with only PO questions — the parent’s classification is unknown.
- A skipped sprint or PO issue has sub-issues — it must not remain permanently unread.
- A parent refresh fails after a good read, and a first parent read fails — both cases need visible error and age information.
- An archived plan’s run start is later than its plan timestamp and all available PR and closure times.
- A held or ready plan uses the actual `fullState()` object shape, with `hasPipeline` on its project.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-150046-epic-data.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Pass the enclosing project's hasPipeline value into the input used by slotWaiting(), and test a held or ready plan using the actual fullState() shape. Raw plan objects do not carry that field. (evidence: apps/dashboard/page/js/slot-wait.js:19, apps/dashboard/routes/project-state.mjs:31, apps/dashboard/routes/project-runs.mjs:304)
2. Represent a parent with fewer readable sub-issues than total as incompletely classified when no readable ticket establishes it as an epic. Keep it out of loose tickets and show its missing count. Test empty rows and rows containing only excluded questions. (evidence: .plans/20261223-150046-epic-data.md:58, .plans/20261223-150046-epic-data.md:78, .plans/20261223-150046-epic-data.md:170)
3. Exclude skipped PO and sprint parents from unread, because the refresh intentionally never reads their sub-issues. Add a test. (evidence: .plans/20261223-150046-epic-data.md:170, .plans/20261223-150046-epic-data.md:178)
4. Explicitly persist a failed parent read's error, clear it after success, and display that error and the last good age in the CLI, including a parent with no prior good read. Add tests for both first-read and later failures. (evidence: .plans/20261223-150046-epic-data.md:81, .plans/20261223-150046-epic-data.md:179, .plans/20261223-150046-epic-data.md:192)
5. Specify how the view obtains run start times for archived plans, whose fullState() rows have run: null, and test an archived run that is the newest movement. (evidence: apps/dashboard/routes/project-runs.mjs:381, .plans/20261223-150046-epic-data.md:79)
6. Add a real-server test that sends a cross-site request to GET /api/epics and checks for 403. (evidence: apps/dashboard/server.mjs:689, .plans/20261223-150046-epic-data.md:226)

SHOULD FIX:
1. Distinguish the repo-list read age from the potentially older sub-issue read age in the CLI. (evidence: .plans/20261223-150046-epic-data.md:105, .plans/20261223-150046-epic-data.md:178)
2. Treat the measured call counts as observations unless they are verified separately; retain the post-merge check of the jq filters. (evidence: .plans/20261223-150046-epic-data.md:47, .plans/20261223-150046-epic-data.md:234)

ADD THESE EDGE CASES:
- An incomplete parent read returns no rows or only excluded PO questions.
- A skipped sprint or PO issue has sub-issues.
- A parent read fails before and after a successful read.
- An archived plan's run start is its epic's newest movement.
- A held or ready plan receives hasPipeline from its project.

Do not change anything the validation did not flag.
```