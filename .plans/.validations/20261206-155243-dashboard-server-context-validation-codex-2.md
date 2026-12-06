## Plan validation (codex): 20261206-155243-dashboard-server-context.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Owner decision] The plan chooses the route-module location “for the owner,” although the parent records it as a decision taken by the plan rather than by the owner — [.plans/20261206-155243-dashboard-server-context.md:30](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155243-dashboard-server-context.md:30), [.plans/20261205-210714-dashboard-split-parent.md:58](/Users/gorantubic/Workspace/claude-config/.plans/20261205-210714-dashboard-split-parent.md:58) — the project rules say not to guess an owner decision — record the owner’s decision if already given; otherwise leave the question open and identify work that can proceed independently.

### Non-blocking concerns

- [Prerequisite] `router.mjs` and the route table do not yet exist in this checkout. Their final signatures and wiring cannot be verified until plan 1 lands; step 1 already calls for checking the merged implementation.

### Edge cases the plan should address

- A missing context key used only by a rarely exercised handler — the proposed startup test checks the declared list, but does not prove that the list includes every context read. Add a check or explicit review of context reads against each needs list.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — the prerequisite router is not yet available.
- [ ] Reference implementation mirrored, deviations justified — final route-table integration awaits the prerequisite.
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — final route-table integration awaits the prerequisite.
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, subject to the prerequisite creating its files
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-155243-dashboard-server-context.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Record the owner's actual decision on where route modules live if it has already been given. Otherwise leave the decision open and identify work that can proceed without it; do not make the decision for the owner. (evidence: .plans/20261206-155243-dashboard-server-context.md:30; .plans/20261205-210714-dashboard-split-parent.md:58; AGENTS.md, Plans)

SHOULD FIX:
1. Keep the prerequisite check against the merged route-table implementation: router.mjs and its final wiring do not yet exist in this checkout. (evidence: .plans/20261205-210714-dashboard-route-table.md:79; .plans/20261206-155243-dashboard-server-context.md:105)

ADD THESE EDGE CASES:
- Check that each module's needs list includes context keys used only by rarely exercised handlers; checking a fake context against the list alone cannot prove the list is complete.

Do not change anything the validation did not flag.
```