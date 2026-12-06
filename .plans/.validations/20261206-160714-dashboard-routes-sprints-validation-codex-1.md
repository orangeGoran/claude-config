## Plan validation (codex): 20261206-160714-dashboard-routes-sprints.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Tests] The plan requires exactly eight route rows, but enumerates seven: one GET and six POST rows. The current server has those seven handlers — [.plans/20261206-160714-dashboard-routes-sprints.md:127](/Users/gorantubic/Workspace/claude-config/.plans/20261206-160714-dashboard-routes-sprints.md:127), [server.mjs:7801](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:7801), [server.mjs:8051](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:8051) — the specified exact-count test cannot pass while preserving the endpoint set — change the count and related descriptions to seven.
- [Tests] The fake `groupProjects` filters its second argument as an array, but `sprintsState` and `sprintTick` pass the state body through to it, and the real function expects its second argument to be the projects array — [.plans/20261206-160714-dashboard-routes-sprints.md:123](/Users/gorantubic/Workspace/claude-config/.plans/20261206-160714-dashboard-routes-sprints.md:123), [server.mjs:1719](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1719), [server.mjs:2289](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2289) — the fake must match the actual call shape used by the moved code and test fixtures — specify that shape explicitly.

### Non-blocking concerns

- [References] The plan attributes both `activeSprints` calls to `watchTick`; the first is in `watchProject` — [server.mjs:4229](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4229), [server.mjs:4432](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:4432). Name both functions in the wiring and steps.
- [References] The route-table and context prerequisites have not landed in this checkout; `apps/dashboard/routes/` does not yet exist. Their final interfaces and the reference implementation cannot be verified until plans 1 and 2 merge. Retain the first-step check against the merged code.
- [Coverage] Existing cross-site coverage exercises three sprint POST paths, rather than each moved endpoint — [conductor.test.mjs:2826](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/conductor.test.mjs:2826). Add or explicitly account for per-endpoint access and error coverage.
- [Harness] The claim that the end-to-end test covers the successful open path is correct, but the harness description cites only the missing-sprint call — [.plans/20261206-160714-dashboard-routes-sprints.md:149](/Users/gorantubic/Workspace/claude-config/.plans/20261206-160714-dashboard-routes-sprints.md:149), [conductor.test.mjs:2791](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/conductor.test.mjs:2791). Cite the success case.

### Edge cases the plan should address

- A failed state build in `GET /api/sprint` — preserve its fixed 500 response and avoid exposing the underlying error.
- A sprint file temporarily absent during recovery — preserve checkpoint state so a later tick does not emit a duplicate event.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-160714-dashboard-routes-sprints.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the route count and related descriptions from eight to seven: one GET and six POST routes. Correct the exact-count unit test accordingly. (evidence: .plans/20261206-160714-dashboard-routes-sprints.md:127; apps/dashboard/server.mjs:7801; apps/dashboard/server.mjs:8051)
2. Specify the state-body and projects-array shape used by the fake groupProjects and its test fixtures, matching the real moved calls. (evidence: .plans/20261206-160714-dashboard-routes-sprints.md:123; apps/dashboard/server.mjs:1719; apps/dashboard/server.mjs:2289)

SHOULD FIX:
1. Name watchProject as the owner of the first activeSprints call, and watchTick as the owner of the second, in the wiring and steps. (evidence: apps/dashboard/server.mjs:4229; apps/dashboard/server.mjs:4432; apps/dashboard/server.mjs:4570)
2. Add or explicitly account for access and error coverage for each moved endpoint; the existing cross-site loop covers three sprint POST paths. (evidence: apps/dashboard/test/conductor.test.mjs:2826)
3. Cite the successful sprint-open end-to-end call in the harness constraints. (evidence: .plans/20261206-160714-dashboard-routes-sprints.md:149; apps/dashboard/test/conductor.test.mjs:2791)
4. Keep the prerequisite interface check after plans 1 and 2 merge; their route modules do not yet exist in this checkout. (evidence: .plans/20261206-160714-dashboard-routes-sprints.md:103)

ADD THESE EDGE CASES:
- Preserve the fixed 500 response when GET /api/sprint cannot build state, without exposing the underlying error. (evidence: apps/dashboard/server.mjs:7805)
- Preserve checkpoint state while a sprint file is temporarily absent during recovery, to prevent duplicate events. (evidence: apps/dashboard/server.mjs:2279)

Do not change anything the validation did not flag.
```