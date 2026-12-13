## Plan validation (codex): 20261213-231135-test-workers-coordinator.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Core budget] The worker advertises `--budget` to the coordinator, but the plan does not pass that budget to the child test line or update its pool budget. The child derives its budget independently from `CHECK_SLOT_BUDGET`, `budget.json` or the machine’s core count — [plan:150](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:150), [plan:151](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:151), [check-slot.mjs:230](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:230) — the coordinator can assign work based on a smaller budget while the child uses more cores than advertised. Define how the worker enforces the advertised budget in the shared test line, including concurrent local tests and changes to the budget, and test that behavior.
- [Part arguments] The offer step does not specify that `args` must be the selected part’s arguments. Existing `one` runs split more than 20 paths into separate parts — [plan:144](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:144), [check-slot.mjs:210](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:210), [check-slot.mjs:960](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:960). Sending the run’s original arguments would run other parts again on the worker. Specify `p.args` for the selected part and test a run with more than 20 paths, with local and remote parts each running exactly once.

### Non-blocking concerns

- [Verification limit] The required `git ls-files` command did not produce its file list in the read-only sandbox. The applicable dashboard rules were read, but the complete set of nested `AGENTS.md` files was not verified. A successful listing and review of any additional applicable files would complete that check.
- [Lifecycle] The plan says closing the worker port removes `remote.json`, but does not identify a production caller of `close()` — [plan:148](/Users/gorantubic/Workspace/claude-config/.plans/20261213-231135-test-workers-coordinator.md:148), [features/index.mjs:49](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/index.mjs:49). Specify the shutdown owner or state that stale-file recovery on the next start is the intended lifecycle.

### Edge cases the plan should address

- A worker’s advertised budget differs from its test-line budget while local tests also run — both workloads must obey the same core limit.
- A `one` run splits into multiple path parts and only one spills — each path must run once, with its options preserved.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261213-231135-test-workers-coordinator.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how the worker enforces its advertised --budget in the shared test line, including concurrent local tests and budget changes, and add tests for that behavior. The child currently derives its budget independently. (evidence: .plans/20261213-231135-test-workers-coordinator.md:150, .plans/20261213-231135-test-workers-coordinator.md:151, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:230)
2. Specify that an offer sends the selected part's p.args, and test a one run with more than 20 paths where local and remote parts each run exactly once. Existing one runs split paths into separate parts. (evidence: .plans/20261213-231135-test-workers-coordinator.md:144, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:210, skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:960)

SHOULD FIX:
1. Identify the production shutdown owner that calls the worker port's close(), or state that stale-file recovery on the next start is the intended lifecycle. (evidence: .plans/20261213-231135-test-workers-coordinator.md:148, apps/dashboard/features/index.mjs:49)
2. List all applicable nested AGENTS.md files with the required git ls-files command and review any additional rules; the validation sandbox did not return the list. (evidence: .codex/skills/validate-plan/SKILL.md)

ADD THESE EDGE CASES:
- An advertised worker budget differs from its test-line budget while local tests also run.
- A one run splits into multiple path parts and only one spills; each path runs once with its options preserved.

Do not change anything the validation did not flag.
```