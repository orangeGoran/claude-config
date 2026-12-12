## Plan validation (codex): 20261212-011209-long-sprint-branches.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The proposed Base check uses `planBase()`’s whole-file regex, while the predecessor’s launcher reads only the plan header. A long-sprint plan with no Base header but an example `Base: sprint/demo` in its body can pass the dashboard check and then run on the repo’s base branch — [project-plans.mjs:45](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/plans/project-plans.mjs:45), [predecessor plan:89](/Users/gorantubic/Workspace/claude-config/.plans/20261207-205558-plan-base-drives-run.md:89), [plan:117](/Users/gorantubic/Workspace/claude-config/.plans/20261212-011209-long-sprint-branches.md:117). Match the merged launcher’s header parsing and handling of duplicate or invalid Base lines; test body examples and conflicting headers.

- [Safety] The deploy-branch check treats a malformed or unreadable bootstrap file as having no deploy branch. `loadJson()` returns the fallback for both cases, so a configured deploy branch can be created when its setting cannot be read — [server.mjs:225](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:225), [plan:118](/Users/gorantubic/Workspace/claude-config/.plans/20261212-011209-long-sprint-branches.md:118). Refuse that repo when an existing configuration cannot be read or parsed, and test that no push occurs.

### Non-blocking concerns

- [Integration] The launch queue starts items without the proposed sprint check. A plan already in the queue can therefore start after its sprint kind or header changes — [launch/routes.mjs:458](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/launch/routes.mjs:458), [plan:121](/Users/gorantubic/Workspace/claude-config/.plans/20261212-011209-long-sprint-branches.md:121). Clarify whether the queue is intended to honor D4 and, if so, recheck it immediately before launch.

- [Dependency] The predecessor has not merged, so its final parser and launcher behavior cannot yet be verified. Revalidate the integration after it merges — [plan:26](/Users/gorantubic/Workspace/claude-config/.plans/20261212-011209-long-sprint-branches.md:26).

### Edge cases the plan should address

- A Base-looking line in a fenced example or after the first heading — it must not select the run base.
- Duplicate, empty or conflicting Base headers — the dashboard and launcher must reach compatible decisions.
- An existing bootstrap configuration that is unreadable or malformed — the deploy-branch guard must not assume it is safe.
- A queued plan whose sprint changes from short to long before its start — the queue may otherwise launch it with an inconsistent Base.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-011209-long-sprint-branches.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the sprint Base check use the merged predecessor launcher's header parsing and compatible handling of duplicate and invalid Base lines. Add tests proving that Base examples in the body or fenced text cannot satisfy a missing header, and that conflicting headers cannot pass the check. The current planBase regex searches the whole file, while the predecessor specifies header-only parsing. (evidence: apps/dashboard/features/plans/project-plans.mjs:45; .plans/20261207-205558-plan-base-drives-run.md:89; .plans/20261212-011209-long-sprint-branches.md:117)
2. Refuse branch creation for a repo when its existing bootstrap configuration cannot be read or parsed, and test that no push occurs. The proposed fallback treats an unknown deploy setting as safe. (evidence: apps/dashboard/server.mjs:225; .plans/20261212-011209-long-sprint-branches.md:118)

SHOULD FIX:
1. Clarify whether the launch queue must honor D4 when a sprint or plan changes after enqueueing. If it must, recheck the rule immediately before launch and add a queue test. (evidence: apps/dashboard/features/launch/routes.mjs:458; .plans/20261212-011209-long-sprint-branches.md:121)
2. Revalidate the parser and launcher integration after the predecessor merges. (evidence: .plans/20261212-011209-long-sprint-branches.md:26)

ADD THESE EDGE CASES:
- Base-looking lines in fenced examples or after the first heading.
- Duplicate, empty or conflicting Base headers.
- An existing bootstrap configuration that is unreadable or malformed.
- A queued plan whose sprint changes from short to long before its start.

Do not change anything the validation did not flag.
```