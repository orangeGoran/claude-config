## Plan validation (codex): 20261207-202948-fleet-drawer-explain.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wave state] A wave with the current hash is held whenever templates are not ready, but the proposed held message handles `!f.ready` only when the hashes differ. It can therefore say to merge a PR or that the dashboard will start work when the wave is held. A failed hash can also make `templatesHash` null, so shortening it needs a fallback. — `apps/dashboard/routes/fleet.mjs:70`, `apps/dashboard/routes/fleet.mjs:145`, `.plans/20261207-202948-fleet-drawer-explain.md:95` — Handle readiness independently of hash equality and test a null hash.
- [Wave state] The canary PR message counts every other member as a future start. Previously tried canaries can remain failed or closed, while only waiting members start as followers. The count and the zero-follower collector message can therefore be wrong. — `apps/dashboard/fleet.mjs:44`, `apps/dashboard/fleet.mjs:131`, `apps/dashboard/fleet.mjs:166` — Count waiting followers and test a rejected prior canary.
- [Wave state] The proposed fallback for every other canary state says an upgrade runs and the owner will merge its PR. A canary can instead be merged, skipped, unchanged, failed or closed while the wave awaits its next tick; those states lead to different transitions. — `apps/dashboard/fleet.mjs:129`, `.plans/20261207-202948-fleet-drawer-explain.md:105` — Describe each transition accurately and test it.
- [Wave state] The older-wave text promises a wave at the next watcher tick and says Start wave asks for it “now.” The server waits for fresh status checks, which may take more ticks; a dashboard without the watcher lock does not run the wave or accept the action. — `apps/dashboard/routes/fleet.mjs:118`, `apps/dashboard/routes/fleet.mjs:123`, `apps/dashboard/routes/fleet.mjs:211` — State the conditions without promising a next-tick start or immediate action.
- [Information loss] The plan drops the existing block reason whenever an older wave takes precedence, and drops the collector answer outside `done`. Both are currently shown whenever present. The existing escaped block-reason assertion also remains required by the plan, so its specified test will fail for the older blocked fixture. — `apps/dashboard/page/app.js:6903`, `apps/dashboard/test/dashboard.test.mjs:4571`, `.plans/20261207-202948-fleet-drawer-explain.md:114` — Preserve these details independently of the next-step message and update the tests.
- [Harness] The plan requires a `self` pill assertion, but the existing drawer fixture contains only `api` and `web`; it does not specify adding a `self` row. — `apps/dashboard/test/dashboard.test.mjs:4574`, `.plans/20261207-202948-fleet-drawer-explain.md:120` — Add a visible self fixture and assert its escaped title.
- [Reference and command] Step 6 puts `--test-name-pattern` after the test file. Node treats arguments after the file as script arguments, so the intended filter is not applied. — `.plans/20261207-202948-fleet-drawer-explain.md:120` — Place the option before the file.
- [Parent plan] The parent requires each child to name it in a `- **Parent**:` header; this plan names it only in prose. — `.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:3`, `.plans/20261207-202948-fleet-drawer-explain.md:3` — Add the header.

### Non-blocking concerns

- [Scope] The intro says Fleet upgrades every project, although membership excludes the dashboard’s own repo, projects without GitHub, and projects that are not outdated. — `docs/plans-dashboard.md:447` — Qualify the intro.
- [Reference] The plan says the change is page-only, but also moves `FLEET_ACTIONS` between server modules. — `.plans/20261207-202948-fleet-drawer-explain.md:9`, `.plans/20261207-202948-fleet-drawer-explain.md:109` — Correct the scope and wiring description.
- [Browser test] The test specifies a committed templates folder but does not state that its HEAD must be on the local `origin/<base>` ref for readiness. — `apps/dashboard/routes/fleet.mjs:82` — Include the remote-ref setup in the fixture instructions.

### Edge cases the plan should address

- A paused wave whose templates are unavailable or have a null hash — the readiness message must remain accurate and rendering must not throw.
- A rejected canary followed by a canary PR — only waiting members can become new followers.
- A blocked wave with no eligible canary left — Next canary can return to the same blocked condition.
- A wave with no outdated members — it is immediately done without a collector start. — `apps/dashboard/fleet.mjs:80`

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-202948-fleet-drawer-explain.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Handle templates not ready regardless of hash equality, and handle a null templates hash without throwing. Add tests for both. (evidence: apps/dashboard/routes/fleet.mjs:70, apps/dashboard/routes/fleet.mjs:145)
2. Count only waiting members as future followers after a canary PR; test a previously rejected canary and the zero-waiting case. (evidence: apps/dashboard/fleet.mjs:44, apps/dashboard/fleet.mjs:131, apps/dashboard/fleet.mjs:166)
3. Give accurate next steps for merged, same, skipped, failed and closed canary states instead of saying each is running and will have a PR to merge. Test those transitions. (evidence: apps/dashboard/fleet.mjs:129)
4. Revise the older-wave and Start wave text so it accounts for status checks taking multiple ticks and the dashboard that owns the watcher. (evidence: apps/dashboard/routes/fleet.mjs:118, apps/dashboard/routes/fleet.mjs:123, apps/dashboard/routes/fleet.mjs:211)
5. Preserve the block reason and collector answer independently of the next-step message, and update the escaped-text assertions accordingly. (evidence: apps/dashboard/page/app.js:6903, apps/dashboard/test/dashboard.test.mjs:4571)
6. Add a visible self row to the drawer test fixture before asserting its tooltip. (evidence: apps/dashboard/test/dashboard.test.mjs:4574)
7. Put --test-name-pattern before the test file in the Step 6 Node command. (evidence: .plans/20261207-202948-fleet-drawer-explain.md:120)
8. Add the required Parent header naming .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md. (evidence: .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:3)

SHOULD FIX:
1. Qualify the intro to describe eligible outdated projects rather than every project. (evidence: docs/plans-dashboard.md:447)
2. Correct the page-only scope claim and add the FLEET_ACTIONS move to the wiring description. (evidence: .plans/20261207-202948-fleet-drawer-explain.md:9, .plans/20261207-202948-fleet-drawer-explain.md:109)
3. Specify the local origin/<base> ref needed for the browser-test templates fixture to be ready. (evidence: apps/dashboard/routes/fleet.mjs:82)

ADD THESE EDGE CASES:
- A paused wave with unavailable templates or a null hash.
- A rejected canary followed by a canary PR.
- A blocked wave with no eligible canary left.
- A wave with no outdated members, which completes without starting a collector.

Do not change anything the validation did not flag.
```