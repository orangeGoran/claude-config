## Plan validation (codex): 20261215-132248-test-workers-linux-pc.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Handoff state] Step 4 says `hand()` ends an incompatible job as `lost` and returns false, and that `confirm()` then returns null. The current `confirm()` instead changes every reserved job for which `hand()` returns false to `waiting` before checking for `lost` — [book.mjs:141](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/test-workers/book.mjs:141) and [plan:118](/Users/gorantubic/Workspace/claude-config/.plans/20261215-132248-test-workers-linux-pc.md:118) — Following the step literally revives the lost reservation and retains its cores. Explicitly change `confirm()` to preserve the terminal state and return null, and retain the planned test for an OS change before confirmation.

### Non-blocking concerns

- [Guide] The manual dispatch check can fail for a Mac worker: the full suite used to occupy the local line can itself spill to that Mac, leaving the line free before the `one` command starts — [plan:143](/Users/gorantubic/Workspace/claude-config/.plans/20261215-132248-test-workers-linux-pc.md:143), [check-slot.mjs:66](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:66). Disable remote dispatch for the line-holding command while leaving it enabled for the command being checked.
- [Guide] The instructions start the worker by hand and then enable a service without first stopping the hand-run process — [plan:140](/Users/gorantubic/Workspace/claude-config/.plans/20261215-132248-test-workers-linux-pc.md:140), [plan:142](/Users/gorantubic/Workspace/claude-config/.plans/20261215-132248-test-workers-linux-pc.md:142). The worker takes an exclusive home lock, so the service cannot start successfully until that process stops — [worker.mjs:117](/Users/gorantubic/Workspace/claude-config/apps/test-worker/worker.mjs:117). Add that transition to the guide.
- [Verification limit] The real Linux, Tailscale, and systemd setup is not verified by this reading-only review. The owner’s planned PC run is needed to verify it — [plan:159](/Users/gorantubic/Workspace/claude-config/.plans/20261215-132248-test-workers-linux-pc.md:159).

### Edge cases the plan should address

- A worker changes OS after reservation but before confirmation — preserve `lost` and release the held cores.
- A manual guide check targets a Mac worker — keep the local line holder local so the intended part waits.
- The worker is already running interactively when its systemd service starts — stop the interactive worker first.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261215-132248-test-workers-linux-pc.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change step 4 to update confirm() so that, when hand() ends an incompatible reserved job as lost, confirm() preserves that terminal state and returns null instead of changing it to waiting. Keep the test for an OS change before confirmation and verify that held cores are released. (evidence: apps/dashboard/features/test-workers/book.mjs:141; .plans/20261215-132248-test-workers-linux-pc.md:118)

SHOULD FIX:
1. Disable remote dispatch for the full suite used to occupy the local line in the guide's manual dispatch check; leave dispatch enabled for the one-file command being checked. Otherwise the suite can itself spill to the Mac worker. (evidence: .plans/20261215-132248-test-workers-linux-pc.md:143; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:66)
2. Tell the owner to stop the interactively started worker before enabling its systemd service, because both use the same exclusive worker-home lock. (evidence: .plans/20261215-132248-test-workers-linux-pc.md:140; .plans/20261215-132248-test-workers-linux-pc.md:142; apps/test-worker/worker.mjs:117)

ADD THESE EDGE CASES:
- A worker changes OS after reservation but before confirmation: the job stays lost and releases its cores.
- The manual dispatch check targets a Mac worker: the local line holder stays local.
- The worker is already running interactively when its systemd service starts.

Do not change anything the validation did not flag.
```