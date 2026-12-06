## Plan validation (codex): 20261206-210252-dashboard-routes-github.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Headless verification] The browser fixture requires `git init` and `git worktree add`, but the listed headless permissions do not allow them. The plan says to report a refusal, but that leaves the required comparison unrun — `.plans/20261206-210252-dashboard-routes-github.md:186`, `.claude/settings.json:7`, `.claude/scripts/auto-pipeline.sh:71` — specify an executable fixture workflow with the necessary scoped allow rules.

### Non-blocking concerns

- [Reference implementation] The route modules and context are described by plans that have not yet merged, so their final signatures and wiring cannot yet be verified — `.plans/20261206-210252-dashboard-routes-github.md:78` — recheck them against the merged code before implementation, as step 1 directs.

### Edge cases the plan should address

- A PR-list refresh already in flight when an action finishes — the action must wait for that stale read before starting the fresh refresh. The current implementation does this at `apps/dashboard/server.mjs:3352`.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — predecessor interfaces are not yet merged
- [ ] Reference implementation mirrored, deviations justified — final predecessor implementation is not yet available
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — predecessor wiring is not yet available
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run — browser fixture commands lack allow rules
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-210252-dashboard-routes-github.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify an executable headless browser-fixture workflow and the scoped allow rules it requires, including for git init and git worktree add. Reporting a refused command leaves the comparison unrun. (evidence: .plans/20261206-210252-dashboard-routes-github.md:186, .claude/settings.json:7, .claude/scripts/auto-pipeline.sh:71)

SHOULD FIX:
1. Keep the instruction to recheck the route-module interfaces and wiring against the merged predecessor plans before implementation; their final code is not yet available to validate. (evidence: .plans/20261206-210252-dashboard-routes-github.md:78)

ADD THESE EDGE CASES:
- An action finishes while a PR-list refresh is already in flight: wait for that stale read, then refresh before answering. (evidence: apps/dashboard/server.mjs:3352)

Do not change anything the validation did not flag.
```