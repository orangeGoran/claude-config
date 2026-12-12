## Plan validation (codex): 20261212-103554-monaco-canceled-crossorigin.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Browser test] Step 1 asks the test to open `apps/dashboard/features/insights/dashboard-insights.test.mjs`, but PR #207’s plan names `apps/dashboard/test/dashboard-insights.test.mjs` as the changed file — `.plans/20261212-103554-monaco-canceled-crossorigin.md:78`, `.plans/done/20261211-172344-dashboard-icon-bar.md:90` — the prescribed click cannot find that file in the PR — correct the path.
- [Headless permissions] Step 1 requires a Node fixture script in the scratch folder, including the clone, but gives no allowed command to run it — `.plans/20261212-103554-monaco-canceled-crossorigin.md:74`, `.claude/scripts/auto-pipeline.sh:81`, `.claude/scripts/auto-pipeline.sh:451` — the listed Node permissions cover specific scripts, not an arbitrary scratch script, so the run can block before reproduction — provide an executable fixture setup using permitted commands and explicitly account for its headless permissions.
- [Control flow] When PR-mode reproduction yields an unexpected cancellation shape, the plan permits implementation if local mode confirms, then requires the PR-mode count to become zero without widening the match — `.plans/20261212-103554-monaco-canceled-crossorigin.md:83`, `.plans/20261212-103554-monaco-canceled-crossorigin.md:85`, `.plans/20261212-103554-monaco-canceled-crossorigin.md:87` — the prescribed guard cannot cover an observed PR error that fails its predicate, so the run can implement a fix known not to meet its goal — stop and report the unexpected PR shape, or define an owner-approved resolution before implementation.

### Non-blocking concerns

- [Verification] The CDN loader implementation, CORS response, public PR contents, and actual browser error shapes were not verified in this read-only review — `.plans/20261212-103554-monaco-canceled-crossorigin.md:22`, `.plans/20261212-103554-monaco-canceled-crossorigin.md:23`, `.plans/20261212-103554-monaco-canceled-crossorigin.md:31` — the planned browser reproduction and network checks must establish them.
- [Control flow] The missing-PR branch says both to stop and to use another PR — `.plans/20261212-103554-monaco-canceled-crossorigin.md:77` — specify whether the replacement is a retry within the run or a future run.
- [Reference] The plan says `main.js` directly imports `monaco.js`; it receives the feature exports through `FEATURE_PAGES.pr` — `.plans/20261212-103554-monaco-canceled-crossorigin.md:66`, `apps/dashboard/page/js/main.js:42` — correct the wiring description.

### Edge cases the plan should address

- A PR-mode cancellation has a different first frame or error shape while local mode reproduces the expected shape — the local result does not establish that the PR error will be suppressed.
- The selected public PR leaves the newest 200 results — the fallback needs an unambiguous retry or stop condition.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-103554-monaco-canceled-crossorigin.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Correct the PR #207 browser-flow file path to apps/dashboard/test/dashboard-insights.test.mjs. (evidence: .plans/20261212-103554-monaco-canceled-crossorigin.md:78; .plans/done/20261211-172344-dashboard-icon-bar.md:90)
2. Give the fixture setup an executable command that has headless permission, including the clone, or provide the required permission through the applicable owner-managed setup. Do not rely on an arbitrary scratch Node script without an allow rule. (evidence: .plans/20261212-103554-monaco-canceled-crossorigin.md:74; .claude/scripts/auto-pipeline.sh:81; .claude/scripts/auto-pipeline.sh:451)
3. Stop and report an unexpected PR-mode cancellation shape, or define an owner-approved resolution before implementation. A confirming local-mode result does not prove that the prescribed predicate will suppress the different PR-mode error. (evidence: .plans/20261212-103554-monaco-canceled-crossorigin.md:83; .plans/20261212-103554-monaco-canceled-crossorigin.md:85; .plans/20261212-103554-monaco-canceled-crossorigin.md:87)

SHOULD FIX:
1. Specify whether the replacement PR is a retry within the run or a future run when PR #207 is missing. (evidence: .plans/20261212-103554-monaco-canceled-crossorigin.md:77)
2. Correct the wiring description: main.js receives the Monaco exports through FEATURE_PAGES.pr. (evidence: .plans/20261212-103554-monaco-canceled-crossorigin.md:66; apps/dashboard/page/js/main.js:42)
3. Retain explicit verification of the CDN loader, CORS response, public PR contents, and actual browser error shapes; these were not verified by the read-only review. (evidence: .plans/20261212-103554-monaco-canceled-crossorigin.md:22; .plans/20261212-103554-monaco-canceled-crossorigin.md:23; .plans/20261212-103554-monaco-canceled-crossorigin.md:31)

ADD THESE EDGE CASES:
- PR-mode cancellation has a different first frame or shape while local mode confirms the expected shape.
- PR #207 is absent from the newest 200 PR results.

Do not change anything the validation did not flag.
```