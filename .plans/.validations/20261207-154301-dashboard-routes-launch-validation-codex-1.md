## Plan validation (codex): 20261207-154301-dashboard-routes-launch.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Verification permissions] `node --check` has no headless allow rule, but the plan requires it in both step 5 and How to verify — `.plans/20261207-154301-dashboard-routes-launch.md:120`, `.plans/20261207-154301-dashboard-routes-launch.md:177`, `.claude/settings.json:33`, `.claude/scripts/auto-pipeline.sh:68` — the run can be blocked at this check. Replace it with an allowed check that proves the same thing, or add an appropriate allow rule before the run.
- [Test expectation] The planned GET `/api/launch-gate` assertion omits `minFreePct` and `gapMs` — `.plans/20261207-154301-dashboard-routes-launch.md:136`, `apps/dashboard/server.mjs:7595` — an exact assertion will fail against the unchanged response and conflicts with the plan’s promise to preserve it. Include both fields and their expected values.
- [Browser test safety] The comparison permits the live dashboard at port 4899 while instructing the tester to launch, remove and change settings; it also omits the required check that each dashboard owns only the test project roots — `.plans/20261207-154301-dashboard-routes-launch.md:167`, `.plans/20261207-154301-dashboard-routes-launch.md:172`, `apps/dashboard/AGENTS.md:14` — those actions could change live data. Require two isolated test dashboards on free ports, verify each `/api/state` before writes, and use separate fixture homes.
- [Browser test setup] The fixture does not specify how the queue stays enabled and both items remain queued, or supply finished-run, generic-run and lane-checker data for the named sibling checks — `.plans/20261207-154301-dashboard-routes-launch.md:167`, `.plans/20261207-154301-dashboard-routes-launch.md:171`, `apps/dashboard/server.mjs:3389`, `apps/dashboard/server.mjs:7566` — the stated comparison cannot reliably reach its expected states. Define the gate, watcher and fixture state for both dashboards, including the sibling screens.

### Non-blocking concerns

- [References] The 3a and 3b route modules are future dependencies, so their final interfaces and the post-merge `CTX` cannot yet be verified against code — `.plans/20261207-154301-dashboard-routes-launch.md:116`. Recheck them after the prerequisite merges, as step 1 directs.
- [Release verification] The plan adds an entry but omits the changelog validation command from How to verify — `changelog.d/AGENTS.md:8`. Add the allowed `node .claude/scripts/changelog-validate.mjs --base origin/main`.

### Edge cases the plan should address

- A queued item remains queued while the gate is closed — the browser comparison needs deterministic `#1` and `#2` states.
- The queue check schedules a follow-up while another check is active — `busy()` must remain true until the scheduled check starts and finishes.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-154301-dashboard-routes-launch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace both required node --check commands with an allowed check that proves the same thing, or arrange an appropriate headless allow rule before the run. (evidence: .plans/20261207-154301-dashboard-routes-launch.md:120, .plans/20261207-154301-dashboard-routes-launch.md:177, .claude/settings.json:33, .claude/scripts/auto-pipeline.sh:68)
2. Correct the GET /api/launch-gate test expectation to include minFreePct and gapMs with their expected values, preserving the existing response. (evidence: .plans/20261207-154301-dashboard-routes-launch.md:136, apps/dashboard/server.mjs:7595)
3. Require two isolated test dashboards on free ports with separate fixture homes; before writes, verify every project root in each dashboard's /api/state belongs to its own fixture. Do not use the live dashboard for the write comparison. (evidence: .plans/20261207-154301-dashboard-routes-launch.md:167, .plans/20261207-154301-dashboard-routes-launch.md:172, apps/dashboard/AGENTS.md:14)
4. Define deterministic watcher and gate settings that keep both plans in line, and provide the finished-run, generic-run and lane-checker fixture data needed for the named browser checks. (evidence: .plans/20261207-154301-dashboard-routes-launch.md:167, .plans/20261207-154301-dashboard-routes-launch.md:171, apps/dashboard/server.mjs:3389, apps/dashboard/server.mjs:7566)

SHOULD FIX:
1. Add node .claude/scripts/changelog-validate.mjs --base origin/main to How to verify. (evidence: changelog.d/AGENTS.md:8)
2. Recheck the 3a and 3b module interfaces and CTX after their prerequisite merges. (evidence: .plans/20261207-154301-dashboard-routes-launch.md:116)

ADD THESE EDGE CASES:
- Keep the gate closed when checking that both queued items show their positions.
- Check busy() while a follow-up queue check is scheduled and until it completes. (evidence: apps/dashboard/server.mjs:4826)

Do not change anything the validation did not flag.
```