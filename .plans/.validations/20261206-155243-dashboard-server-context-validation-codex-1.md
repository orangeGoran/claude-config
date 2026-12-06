## Plan validation (codex): 20261206-155243-dashboard-server-context.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] The Scout module needs `safeName`, but neither `SCOUT_NEEDS` nor `CTX` includes it — [server.mjs:2684](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2684), [plan:108](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155243-dashboard-server-context.md:108), [plan:120](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155243-dashboard-server-context.md:120) — copying `scoutUnmute()` as specified leaves an unresolved name, so unmute requests fail at runtime. Add `safeName` to the context and needs list, use it in the moved function, and test valid and invalid project names.

### Non-blocking concerns

- [Tests] The proposed closure-isolation test uses only the refusal path, which never sets `scoutChild`; it cannot establish that the factories have independent child state — [server.mjs:2698](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2698), [plan:146](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155243-dashboard-server-context.md:146). Use a controllable spawn seam to exercise one active child, or remove the unsupported isolation claim.
- [Project rules] Plan 1 adds a rule that endpoints live directly in `server.mjs`, while this plan adds a rule that an area’s endpoints live in `routes/` — [route-table plan:103](/Users/gorantubic/Workspace/claude-config/.plans/20261205-210714-dashboard-route-table.md:103), [plan:124](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155243-dashboard-server-context.md:124). Update the earlier rule to describe both registration and area modules.
- [Verification] The prerequisite router, route table and their final signatures cannot yet be verified in this checkout; they are specified by the waiting plan — [plan:7](/Users/gorantubic/Workspace/claude-config/.plans/20261206-155243-dashboard-server-context.md:7), [route-table plan:75](/Users/gorantubic/Workspace/claude-config/.plans/20261205-210714-dashboard-route-table.md:75). Recheck the merged prerequisite before implementation.

### Edge cases the plan should address

- A malformed project name in Scout unmute — the existing `safeName` guard must still reject it before constructing a state-file path.
- Two Scout factories where one has an active child — a refusal-only test cannot show that the other factory’s running state stays independent.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-155243-dashboard-server-context.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add safeName to CTX and SCOUT_NEEDS, use ctx.safeName in the moved scoutUnmute function, and test valid and invalid project names. The current function calls safeName, but the specified context and needs list omit it. (evidence: apps/dashboard/server.mjs:2684; .plans/20261206-155243-dashboard-server-context.md:108; .plans/20261206-155243-dashboard-server-context.md:120)

SHOULD FIX:
1. Replace the Scout closure-isolation test with a test that can put one factory in an active-child state, or remove the claim that the refusal-only test proves isolation. (evidence: apps/dashboard/server.mjs:2698; .plans/20261206-155243-dashboard-server-context.md:146)
2. Update the endpoint rule added by plan 1 so it agrees with registration of area routes from modules. (evidence: .plans/20261205-210714-dashboard-route-table.md:103; .plans/20261206-155243-dashboard-server-context.md:124)
3. Recheck the router, route table and wrapper signatures against the merged prerequisite before implementation; they are not yet present in this checkout. (evidence: .plans/20261206-155243-dashboard-server-context.md:7; .plans/20261205-210714-dashboard-route-table.md:75)

ADD THESE EDGE CASES:
- A malformed Scout project name must be rejected before constructing a state-file path.
- One Scout factory has an active child while a second factory remains independent.

Do not change anything the validation did not flag.
```