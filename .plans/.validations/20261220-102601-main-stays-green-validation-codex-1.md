## Plan validation (codex): 20261220-102601-main-stays-green.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Broken reference] Step 5 uses `{ project, slug }`, but neither affected test declares `project`; they pass `'ct-web'` and `'eng-web'` explicitly. The proposed callback would repeatedly raise `ReferenceError`, which `until()` catches until it times out. The engine test has two resume calls, not three. — `.plans/20261220-102601-main-stays-green.md:88`, `apps/dashboard/features/watcher/watcher-tickets.test.mjs:26`, `apps/dashboard/features/watcher/watcher-tickets.test.mjs:56`, `apps/dashboard/features/watcher/watcher-tickets.test.mjs:65`, `apps/dashboard/features/watcher/watcher-helpers.mjs:110` — Preserve each existing project value in the retry.
- [Deadlock] Step 9 holds the first `/worker/done` answer until a retry can occur. `sendDone()` awaits that answer before it can decide to retry, so waiting for a second call before answering the first is circular. — `.plans/20261220-102601-main-stays-green.md:96`, `apps/test-worker/worker.mjs:482`, `apps/test-worker/worker.mjs:495` — Specify a bounded sequence that answers the first request and keeps enough retry time for a second request, while retaining both the 500 and dropped-answer cases.
- [Process cleanup] Step 6 waits after killing the wrapper and grandchild, but does not stop the fake suite process or its detached process group. If an assertion fails before the normal SIGTERM path, killing the wrapper does not stop that group; the fake waits indefinitely for a file and can keep the test process open. — `.plans/20261220-102601-main-stays-green.md:89`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs:56`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs:1454`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:927` — Capture and terminate the test-owned group or its processes, then await their exit before removing the fixture, including early-failure paths.
- [Timeout handling] The worker test’s `until()` returns `false` on timeout; it does not throw. Step 9 relies on it to release gated children and jobs, but does not require checking the return value or releasing gates in failure cleanup. A failed wait can therefore continue without proving its condition or leave a job or child running. — `.plans/20261220-102601-main-stays-green.md:92`, `apps/test-worker/test/worker.test.mjs:1141` — Assert each wait succeeds and specify bounded `finally` cleanup for the gated jobs and children.

### Non-blocking concerns

- [Verification] The plan calls the pipeline’s full unit-suite gate its load evidence, but an unattended pipeline runs a scoped gate; the dashboard runs the full suite as a batch after merge. The stated lack of a `test-cost.mjs` allow rule is also outdated. — `.plans/20261220-102601-main-stays-green.md:111`, `.claude/skills/skill-3-test/SKILL.md:155`, `.claude/settings.json:57` — Correct the evidence and distinguish pre-merge checks from post-merge load evidence.
- [Verification] The claimed reproductions and flaky root causes were not independently verified in this read-only review. A test run and the cited run outputs would be needed to confirm them.
- [Coverage] The existing guard test proves list membership but does not directly exercise the `review-patch` command through the rendered hook. — `test/test-line-guard.test.mjs:37`, `test/test-line-guard.test.mjs:80` — Add a direct acceptance assertion for that command.
- [Deferred copy] The live repository hook remains unchanged until the owner performs the hand copy, so the template fix alone does not unblock its `review-patch` command. — `.plans/20261220-102601-main-stays-green.md:85`, `.claude/scripts/test-line-guard.mjs:39` — State this consequence and verify the copy after the hand step.

### Edge cases the plan should address

- A worker gate condition never occurs or a child exits before printing — fail within a bound and release or stop every remaining child.
- The check-slot test fails before PID files or the grandchild exist — cleanup must tolerate missing files and leave no detached group.
- A resume returns a permanent error rather than a transient busy response — report the response instead of retrying it until a generic timeout.
- The first done response is delayed beyond the retry deadline — fail clearly without leaving the coordinator or job open.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-102601-main-stays-green.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve the existing project values in the resume retries: 'ct-web' for the cross-repo test and 'eng-web' for the engine test. Correct the count to two engine resumes. The proposed `project` variable is undefined and until() catches the resulting error until timeout. (evidence: .plans/20261220-102601-main-stays-green.md:88; apps/dashboard/features/watcher/watcher-tickets.test.mjs:26; apps/dashboard/features/watcher/watcher-tickets.test.mjs:56; apps/dashboard/features/watcher/watcher-tickets.test.mjs:65; apps/dashboard/features/watcher/watcher-helpers.mjs:110)
2. Replace the circular done-retry gate with a bounded sequence that answers the first request and leaves enough time for a second request. Keep coverage for both HTTP 500 and a dropped answer. sendDone() awaits the first response before retrying. (evidence: .plans/20261220-102601-main-stays-green.md:96; apps/test-worker/worker.mjs:482; apps/test-worker/worker.mjs:495; apps/test-worker/test/worker.test.mjs:384)
3. Specify how the check-slot test captures, stops and waits for its test-owned fake suite and detached process group, as well as the wrapper and grandchild, before deleting the fixture. Cover failures before the normal SIGTERM path and tolerate missing PID files. (evidence: .plans/20261220-102601-main-stays-green.md:89; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs:56; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs:1454; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:927)
4. Require an assertion of every worker until() result and bounded finally cleanup that releases or stops gated jobs and children on timeout or early exit. The helper returns false on timeout. (evidence: .plans/20261220-102601-main-stays-green.md:92; apps/test-worker/test/worker.test.mjs:1141)

SHOULD FIX:
1. Correct the load-evidence claim: unattended pipeline runs use a scoped gate, and the dashboard runs the full suite after merge. The test-cost command now has an allow rule. Distinguish pre-merge checks from post-merge evidence. (evidence: .plans/20261220-102601-main-stays-green.md:111; .claude/skills/skill-3-test/SKILL.md:155; .claude/settings.json:57)
2. Add a direct assertion that the rendered test-line hook accepts the review-patch self-test command. (evidence: test/test-line-guard.test.mjs:37; test/test-line-guard.test.mjs:80)
3. State that the repository's live hook remains unfixed until the owner copies the template, and add a verification for that hand copy. (evidence: .plans/20261220-102601-main-stays-green.md:85; .claude/scripts/test-line-guard.mjs:39)

ADD THESE EDGE CASES:
- A worker gate condition never occurs or a child exits before printing.
- Check-slot cleanup runs before PID files or the grandchild exist.
- A resume returns a permanent error instead of a transient busy response.
- The first done response is delayed beyond the retry deadline.

Do not change anything the validation did not flag.
```