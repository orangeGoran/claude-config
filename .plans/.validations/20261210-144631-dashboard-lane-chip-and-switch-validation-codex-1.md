## Plan validation (codex): 20261210-144631-dashboard-lane-chip-and-switch.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Launch wiring] Step 7 combines the mode flag and `--fast` into the group key, then passes that key as one `flag` argument while also referring to `fast` outside the per-item calculation — [.plans/20261210-144631-dashboard-lane-chip-and-switch.md:151](/Users/gorantubic/Workspace/claude-config/.plans/20261210-144631-dashboard-lane-chip-and-switch.md:151), [server.mjs:1038](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1038) — a fast group can receive a single invalid argument such as `--to-pr --fast`, or an out-of-scope `fast`, instead of two arguments. Store the mode and fast choice separately per group and pass each as its own argument.
- [Browser test safety] The browser-test fixture does not require checking that every project root in the test server’s `/api/state` belongs to its temporary folder before clicks that write — [.plans/20261210-144631-dashboard-lane-chip-and-switch.md:208](/Users/gorantubic/Workspace/claude-config/.plans/20261210-144631-dashboard-lane-chip-and-switch.md:208), [apps/dashboard/AGENTS.md:15](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:15) — a stale or wrongly configured server could receive the launch clicks. Add the required ownership check before any write.
- [Endpoint tests] The server-level tests omit the new endpoint’s validation-error and missing-plan responses — [.plans/20261210-144631-dashboard-lane-chip-and-switch.md:189](/Users/gorantubic/Workspace/claude-config/.plans/20261210-144631-dashboard-lane-chip-and-switch.md:189), [.plans/20261210-144631-dashboard-lane-chip-and-switch.md:77](/Users/gorantubic/Workspace/claude-config/.plans/20261210-144631-dashboard-lane-chip-and-switch.md:77) — fake-context tests do not verify the real `planPost()` and route wiring for 400 and 404 responses. Add those cases through the real test server.

### Non-blocking concerns

- [Dependency] The launch module and its test do not exist yet; their final signatures and wiring cannot be verified until plan 3c merges. Step 1 already stops if the module is absent; recheck the merged implementation before applying the plan.
- [Consistency] The plan says `escA` is passed as a parameter, then directs the module to define it locally — [.plans/20261210-144631-dashboard-lane-chip-and-switch.md:53](/Users/gorantubic/Workspace/claude-config/.plans/20261210-144631-dashboard-lane-chip-and-switch.md:53), [.plans/20261210-144631-dashboard-lane-chip-and-switch.md:154](/Users/gorantubic/Workspace/claude-config/.plans/20261210-144631-dashboard-lane-chip-and-switch.md:154). Make the descriptions agree.
- [Owner decision] The plan records an unresolved question about the 3c branch and explains why its `Waits for` condition may never become true — [.plans/20261210-144631-dashboard-lane-chip-and-switch.md:57](/Users/gorantubic/Workspace/claude-config/.plans/20261210-144631-dashboard-lane-chip-and-switch.md:57). Resolve it with the owner before relying on automatic launch.

### Edge cases the plan should address

- A batch containing both fast and full plans in the same mode — verify separate launcher calls and separate arguments.
- A stale test dashboard occupying the chosen port — verify project roots before the first state-changing browser action.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-144631-dashboard-lane-chip-and-switch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change step 7 to retain the mode flag and fast choice separately for each group, and pass them as separate launcher arguments. The current combined group key would be passed as one flag and `fast` is calculated per item. Keep the mixed fast/full batch test. (evidence: .plans/20261210-144631-dashboard-lane-chip-and-switch.md:151; apps/dashboard/server.mjs:1038)
2. Add a check before browser actions that write: every project root returned by the test dashboard’s /api/state must belong to the test’s own temporary folder. (evidence: .plans/20261210-144631-dashboard-lane-chip-and-switch.md:208; apps/dashboard/AGENTS.md:15)
3. Add real-server /api/lane cases for a validation error (400) and a missing plan (404), in addition to the fake-context cases. (evidence: .plans/20261210-144631-dashboard-lane-chip-and-switch.md:77; .plans/20261210-144631-dashboard-lane-chip-and-switch.md:189)

SHOULD FIX:
1. Make the descriptions of escA agree: either pass it as a parameter or define it locally, consistently with the implementation steps. (evidence: .plans/20261210-144631-dashboard-lane-chip-and-switch.md:53; .plans/20261210-144631-dashboard-lane-chip-and-switch.md:154)
2. Keep the 3c branch question open for the owner and resolve it before relying on automatic launch; recheck the merged launch module and its tests in step 1. (evidence: .plans/20261210-144631-dashboard-lane-chip-and-switch.md:57; .plans/20261210-144631-dashboard-lane-chip-and-switch.md:139)

ADD THESE EDGE CASES:
- A batch containing fast and full plans in the same mode must produce separate launcher calls with separate arguments.
- A stale test dashboard on the selected port must be detected before a state-changing browser action.

Do not change anything the validation did not flag.
```