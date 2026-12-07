## Plan validation (codex): 20261207-105242-dash-push-parent-plans.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Release note] The plan specifies `audience: internal` and no customer text for a user-visible change to push and launch behavior — [plan:101](/Users/gorantubic/Workspace/claude-config/.plans/20261207-105242-dash-push-parent-plans.md:101); [changelog guide:42](/Users/gorantubic/Workspace/claude-config/changelog.d/README.md:42) — The guide reserves `internal` for changes that affect no user or customer agent and calls for `both` for changed endpoint behavior. Specify `audience: both` and a `customer.en` entry.

### Non-blocking concerns

- [Docs] The proposed watcher sentence says to start a parent plan by hand, although the repository says parent plans hold no steps and are never launched — [plan:99](/Users/gorantubic/Workspace/claude-config/.plans/20261207-105242-dash-push-parent-plans.md:99); [AGENTS.md](/Users/gorantubic/Workspace/claude-config/AGENTS.md) — Say to launch the child plans instead.
- [Discrepancy] The affected-files section says the conductor’s “act on your own” line changes, while step 8 expressly changes no other intro line — [plan:70](/Users/gorantubic/Workspace/claude-config/.plans/20261207-105242-dash-push-parent-plans.md:70); [plan:97](/Users/gorantubic/Workspace/claude-config/.plans/20261207-105242-dash-push-parent-plans.md:97) — Align the sections.
- [Verification] The helper step says all non-string inputs give false, but `String(content || '')` can convert a truthy non-string value to marker text — [plan:90](/Users/gorantubic/Workspace/claude-config/.plans/20261207-105242-dash-push-parent-plans.md:90) — Either check the input type explicitly or narrow the stated contract.

### Edge cases the plan should address

- A pre-existing go record for a parent plan — the watcher guard should hold it even if the record and current blob match. Add a regression test for that start path.
- A parent-only lead report with no READY child — assert that the conductor intro directs a push in that case, as the decision requires.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-105242-dash-push-parent-plans.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the release note to audience: both and include customer.en for the user-visible push and launch behavior (evidence: .plans/20261207-105242-dash-push-parent-plans.md:101; changelog.d/README.md:42).

SHOULD FIX:
1. Replace the instruction to start a parent plan by hand with an instruction to launch its child plans (evidence: .plans/20261207-105242-dash-push-parent-plans.md:99; AGENTS.md Plans).
2. Align the affected-files description with step 8 on whether the conductor’s “act on your own” line changes (evidence: .plans/20261207-105242-dash-push-parent-plans.md:70 and :97).
3. Make the helper explicitly reject non-string input or narrow its stated contract (evidence: .plans/20261207-105242-dash-push-parent-plans.md:90).

ADD THESE EDGE CASES:
- A pre-existing go record whose parent-plan content matches its recorded blob must remain held by the watcher.
- A lead report that names only a changed parent plan, with no READY child, directs the conductor to push that parent.

Do not change anything the validation did not flag.
```