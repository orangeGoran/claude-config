## Plan validation (codex): 20261217-125906-this-mac-in-worker-order.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Duplicate execution] The ahead-confirm timeout path cancels the job and then runs the part locally, but a confirm may have succeeded while its response was lost. `cancelJob()` does not report whether cancellation succeeded, so the worker and this Mac can run the same part concurrently — [plan:113](/Users/gorantubic/Workspace/claude-config/.plans/20261217-125906-this-mac-in-worker-order.md:113), [check-slot-remote.mjs:370](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:370), [check-slot-remote.mjs:397](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:397). Define a recovery path that establishes the remote outcome before starting a local copy, and test a successful confirm with a lost response and failed cancellation.

- [Ownership] The proposed stale-file retry calls `writeRemote()` without repeating the process ownership check used by `saveRank()`. Another live dashboard can acquire the shared pool file between the failed write and retry, after which this retry replaces its file — [plan:110](/Users/gorantubic/Workspace/claude-config/.plans/20261217-125906-this-mac-in-worker-order.md:110), [routes.mjs:151](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/routes.mjs:151). Recheck ownership on every retry and stop retrying if another process owns the file; add a takeover test.

- [Browser test rule] The browser test specifies a free port and throwaway data but does not check that the dashboard reached at that port is its own before clicking Save — [plan:177](/Users/gorantubic/Workspace/claude-config/.plans/20261217-125906-this-mac-in-worker-order.md:177), [apps/dashboard/AGENTS.md:39](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:39). Add the required `/api/state` project-root ownership check before any click or POST.

### Non-blocking concerns

- [Verification] The plan’s statement about current open pipeline issues was not verified: the review permits repository reads only. A permitted GitHub issue-list read outside this review would establish the current state.

### Edge cases the plan should address

- A confirm succeeds but its response and the subsequent cancellation response are lost — the local copy must not start while the worker may run.
- A different live dashboard takes ownership of `remote.json` before a stale-write retry — the retry must preserve its file.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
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
Update the plan at .plans/20261217-125906-this-mac-in-worker-order.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the ahead-confirm timeout fallback with a recovery path that establishes the remote outcome before a local copy starts. Add a test where confirm succeeds but its response is lost and cancellation fails; prove the part cannot execute both remotely and locally. (evidence: .plans/20261217-125906-this-mac-in-worker-order.md:113; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot-remote.mjs:370 and :397)
2. Recheck remote.json ownership on every stale-write retry, and stop retrying if another live dashboard owns the file. Add a test in which ownership changes between the failed write and retry. (evidence: .plans/20261217-125906-this-mac-in-worker-order.md:110; apps/dashboard/features/test-workers/routes.mjs:151)
3. Add a browser-test check of /api/state proving that every project root belongs to the test's own folder before any click or POST. (evidence: .plans/20261217-125906-this-mac-in-worker-order.md:177; apps/dashboard/AGENTS.md:39)

SHOULD FIX:
1. Verify the statement about open from-pipeline issues using a permitted GitHub issue-list read, or mark it unverified. (evidence: .plans/20261217-125906-this-mac-in-worker-order.md:29)

ADD THESE EDGE CASES:
- Confirm succeeds while its response and the subsequent cancellation response are lost.
- Another live dashboard takes ownership of remote.json before a stale-write retry.

Do not change anything the validation did not flag.
```