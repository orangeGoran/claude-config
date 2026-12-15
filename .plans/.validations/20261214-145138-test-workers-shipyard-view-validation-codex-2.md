## Plan validation (codex): 20261214-145138-test-workers-shipyard-view.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Verification permissions] The browser test requires `git init` and `git -C <tmp>/acme-web remote add`, but neither command has a headless allow rule. The run can stop before it reaches the browser checks. — [.plans/20261214-145138-test-workers-shipyard-view.md:186](/Users/gorantubic/Workspace/claude-config/.plans/20261214-145138-test-workers-shipyard-view.md:186), [.claude/settings.json:5](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:5), [.claude/scripts/auto-pipeline.sh:81](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:81) — Use an already permitted fixture setup or provide an authorized, permitted setup path.
- [Browser test] The expected pill value `workers 4/6` conflicts with the setup and the plan’s live-worker rule: `pc` has just polled with a budget of 6, so both `pc` and `mini` count for two minutes and the sum is `4/12`. The first `pc` poll also blocks for up to 50 seconds before the next step. — [.plans/20261214-145138-test-workers-shipyard-view.md:144](/Users/gorantubic/Workspace/claude-config/.plans/20261214-145138-test-workers-shipyard-view.md:144), [.plans/20261214-145138-test-workers-shipyard-view.md:193](/Users/gorantubic/Workspace/claude-config/.plans/20261214-145138-test-workers-shipyard-view.md:193), [.plans/20261213-231135-test-workers-coordinator.md:149](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:149) — Make the poll timing explicit and align the expected value with the workers that are live when the screenshot is taken.
- [Browser test] The comparison says Settings looks as before when `workers.json` is absent, but the specified empty worker response draws a new card with a start hint. — [.plans/20261214-145138-test-workers-shipyard-view.md:149](/Users/gorantubic/Workspace/claude-config/.plans/20261214-145138-test-workers-shipyard-view.md:149), [.plans/20261214-145138-test-workers-shipyard-view.md:193](/Users/gorantubic/Workspace/claude-config/.plans/20261214-145138-test-workers-shipyard-view.md:193) — Choose and test one consistent empty-state behavior.

### Non-blocking concerns

- [Upstream dependency] The coordinator feature and its API are not in the current checkout, so its signatures, consumers, and final response shape cannot yet be verified. The plan’s wait and first step account for the dependency, but review the merged implementation before proceeding. — [.plans/20261214-145138-test-workers-shipyard-view.md:23](/Users/gorantubic/Workspace/claude-config/.plans/20261214-145138-test-workers-shipyard-view.md:23), [apps/dashboard/features/index.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/index.mjs)
- [Error handling] The route specifies a fixed write-error response, while the server’s outer catch returns `String(e)`. Name the switch handler’s local catch as the owner of write failures and test that internal error text is absent. — [.plans/20261214-145138-test-workers-shipyard-view.md:142](/Users/gorantubic/Workspace/claude-config/.plans/20261214-145138-test-workers-shipyard-view.md:142), [apps/dashboard/server.mjs:703](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:703)

### Edge cases the plan should address

- A worker polls just before the screenshot but has no active poll when it is drawn — its recent `seenAt` still contributes its budget to the pill.
- A switch-file write throws with an internal path in its error — the HTTP response must retain the fixed error text.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — coordinator implementation awaits merge
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — upstream consumers await verification after merge
- [ ] Wiring & registration matches the code — coordinator wiring awaits verification after merge
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run — browser setup commands lack allow rules
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261214-145138-test-workers-shipyard-view.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the browser test's git init and git -C remote add setup with an authorized setup that the headless run can execute, or provide the required permitted setup path. (evidence: .plans/20261214-145138-test-workers-shipyard-view.md:186, .claude/settings.json:5, .claude/scripts/auto-pipeline.sh:81)
2. Specify the timing and background handling of the pc poll, and align the expected pill value with both recently seen workers: their 6-core budgets make the stated setup 4/12, not 4/6. (evidence: .plans/20261214-145138-test-workers-shipyard-view.md:144, .plans/20261214-145138-test-workers-shipyard-view.md:193, .plans/20261213-231135-test-workers-coordinator.md:149)
3. Reconcile the no-workers.json browser expectation with the specified empty worker card and its start hint. (evidence: .plans/20261214-145138-test-workers-shipyard-view.md:149, .plans/20261214-145138-test-workers-shipyard-view.md:193)

SHOULD FIX:
1. Require rechecking the coordinator's actual signatures, response shape and consumers after plan 1 merges. (evidence: .plans/20261214-145138-test-workers-shipyard-view.md:23, apps/dashboard/features/index.mjs)
2. Name the switch handler's local catch as the owner of write failures and test that its response excludes internal error text. (evidence: .plans/20261214-145138-test-workers-shipyard-view.md:142, apps/dashboard/server.mjs:703)

ADD THESE EDGE CASES:
- A recently seen worker with no active poll still contributes its budget to the pill.
- A switch-file write error containing an internal path returns only the fixed error text.

Do not change anything the validation did not flag.
```