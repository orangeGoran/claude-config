## Plan validation (codex): 20261207-154301-dashboard-routes-launch.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Headless permissions] The browser test requires an old checkout from a worktree of `origin/main`, but no listed headless allow rule permits `git worktree add` — `.plans/20261207-154301-dashboard-routes-launch.md:175`, `.claude/settings.json:4`, `.claude/scripts/auto-pipeline.sh:68`, `.claude/scripts/auto-pipeline.sh:288` — the required comparison cannot be set up under the documented run permissions. The instruction to report a refused fixture command does not make the required test runnable. Add an authorized, reviewable setup method and the matching allow rule, or revise the test to use an already authorized setup.

### Non-blocking concerns

- [Prerequisite] The final `sprints` and `github` module wiring cannot be verified against merged code yet. The plan explicitly waits for plan 3b and instructs the implementer to inspect the merged result — `.plans/20261207-154301-dashboard-routes-launch.md:7`, `.plans/20261207-154301-dashboard-routes-launch.md:118` — recheck the context keys and consumers after that merge.

### Edge cases the plan should address

- A prerequisite plan merges with different context keys or changes a launch consumer — the move must use the merged code and preserve all outside callers.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — prerequisite module wiring remains unverified until plans 3a and 3b merge
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — prerequisite module wiring remains unverified
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run — browser-test worktree setup lacks an allow rule
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-154301-dashboard-routes-launch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give the browser test an authorized, reviewable way to obtain the old origin/main checkout, with a matching headless allow rule, or revise the test to use an already authorized setup. The current worktree setup has no listed allow rule; reporting a refusal does not make the required comparison runnable. (evidence: .plans/20261207-154301-dashboard-routes-launch.md:175, .claude/settings.json:4, .claude/scripts/auto-pipeline.sh:68, .claude/scripts/auto-pipeline.sh:288)

SHOULD FIX:
1. Retain the check of the actual merged prerequisite modules and explicitly recheck their context keys and launch consumers after plan 3b merges; their final wiring cannot yet be verified. (evidence: .plans/20261207-154301-dashboard-routes-launch.md:7, .plans/20261207-154301-dashboard-routes-launch.md:118)

ADD THESE EDGE CASES:
- A prerequisite merges with different context keys or changes a launch consumer: use the merged code and preserve every outside caller.

Do not change anything the validation did not flag.
```