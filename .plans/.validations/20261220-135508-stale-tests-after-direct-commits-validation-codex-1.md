## Plan validation (codex): 20261220-135508-stale-tests-after-direct-commits.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Verification] The scoped test command passes all six files to one `node --test` invocation, including three files that start dashboard servers. The wrapper keeps up to 20 paths in one part, and the scoped command has no concurrency limit (`.claude/scripts/check-slot.mjs:251`, `.claude/bootstrap.json:100`, `apps/dashboard/features/chat/dashboard-project-chat.test.mjs:21`, `apps/dashboard/features/checklist/dashboard-page-checklist.test.mjs:22`, `apps/dashboard/test/dashboard-scope-page.test.mjs:22`). This conflicts with the rule to run server test files one at a time (`apps/dashboard/AGENTS.md:36`) and can introduce timing failures. Run the server test files sequentially through separate test-line calls, or specify a supported single-file concurrency limit.
- [Verification] `git diff --stat origin/main` only prints a summary; it does not fail when the diff contains unexpected files or changes (`.plans/20261220-135508-stale-tests-after-direct-commits.md:120`). Give the diff inspection an explicit acceptance criterion and add a check that fails when the criterion it verifies is violated.

### Non-blocking concerns

- [Test method] The proposed leftover-directive revert check says to add a line to a rendered file in a scratch run, but both tests create fresh rendered repositories inside the test and remove them afterward (`test/run-report.test.mjs:103`, `test/ship-script.test.mjs:101`). Specify how the injected directive reaches the file before the assertion, so the check can be reproduced.
- [Evidence] The stated reproduction and the status of PR #422 were not verified in this read-only review. A test-line run at the named revision and a current PR status check would establish them.

### Edge cases the plan should address

- A leftover directive and a plain diff hunk in the same rendered file — the revised check should reject the directive while accepting the hunk.
- The checklist harness has no `cin` element — the cut-out `showDockChat()` should complete without a focus error after the asynchronous paint.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-135508-stale-tests-after-direct-commits.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change verification so the dashboard server test files run one at a time through the test line, either as separate sequential calls or with a supported single-file concurrency limit. The current six-file call is one part with no concurrency limit, and three files start dashboard servers. (evidence: .plans/20261220-135508-stale-tests-after-direct-commits.md:119, .claude/scripts/check-slot.mjs:251, .claude/bootstrap.json:100, apps/dashboard/AGENTS.md:36)
2. Give the diff inspection an explicit acceptance criterion and add a check that fails when the criterion it verifies is violated; git diff --stat alone only prints a summary. (evidence: .plans/20261220-135508-stale-tests-after-direct-commits.md:120)

SHOULD FIX:
1. Explain how to inject a leftover directive into the rendered file before each assertion during the scratch revert check, since the tests create and clean up fresh rendered repositories themselves. (evidence: test/run-report.test.mjs:103, test/ship-script.test.mjs:101)
2. Verify the stated reproduction at the named revision and the current status of PR #422 before relying on them. (evidence: .plans/20261220-135508-stale-tests-after-direct-commits.md:15)

ADD THESE EDGE CASES:
- A rendered file containing both a leftover directive and a plain diff hunk: reject the directive and accept the hunk.
- The checklist harness has no cin element: the asynchronous paint completes without a focus error.

Do not change anything the validation did not flag.
```