## Plan validation (codex): 20261207-202948-fleet-drawer-explain.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The paused-line instruction reads `t.next` even when there is no wave, but `fleetWaveText()` returns `null` in that case — [.plans/20261207-202948-fleet-drawer-explain.md:99](/Users/gorantubic/Workspace/claude-config/.plans/20261207-202948-fleet-drawer-explain.md:99), [.plans/20261207-202948-fleet-drawer-explain.md:123](/Users/gorantubic/Workspace/claude-config/.plans/20261207-202948-fleet-drawer-explain.md:123) — The no-wave drawer can throw instead of rendering. Guard the access and test both paused and unpaused no-wave responses.

- [Correctness] The canary next-step rules promise a new canary after `same` or `skipped`, and promise selection when `canary` is null, without checking the remaining members — [.plans/20261207-202948-fleet-drawer-explain.md:109](/Users/gorantubic/Workspace/claude-config/.plans/20261207-202948-fleet-drawer-explain.md:109), [fleet.mjs:128](/Users/gorantubic/Workspace/claude-config/apps/dashboard/fleet.mjs:128), [fleet.mjs:150](/Users/gorantubic/Workspace/claude-config/apps/dashboard/fleet.mjs:150) — The next tick can adopt an existing run, advance to the collector when all members are `same` or `skipped`, or block when no canary remains. Describe those outcomes accurately and test them.

- [Correctness] The `collect` rule always says the collector starts — [.plans/20261207-202948-fleet-drawer-explain.md:116](/Users/gorantubic/Workspace/claude-config/.plans/20261207-202948-fleet-drawer-explain.md:116), [fleet.mjs:116](/Users/gorantubic/Workspace/claude-config/apps/dashboard/fleet.mjs:116) — A saved `wave.collect` means the collector start was already recorded; the next step finishes the wave instead. Distinguish an unstarted collector from a recorded start and test both.

### Non-blocking concerns

- [Clarity] A null templates hash is labeled “for older templates,” although the current hash is unknown — [.plans/20261207-202948-fleet-drawer-explain.md:100](/Users/gorantubic/Workspace/claude-config/.plans/20261207-202948-fleet-drawer-explain.md:100) — Use an unknown comparison label when the hash cannot be read.

- [Test setup] The browser-test fixture depends on manually written registry and wave data, but does not specify their complete valid shapes or how the fixture will be changed between cases — [.plans/20261207-202948-fleet-drawer-explain.md:158](/Users/gorantubic/Workspace/claude-config/.plans/20261207-202948-fleet-drawer-explain.md:158), [docs/plans-dashboard.md:469](/Users/gorantubic/Workspace/claude-config/docs/plans-dashboard.md:469) — Specify the fixture fields and reload procedure, including the test-dashboard ownership check before interaction.

### Edge cases the plan should address

- A no-wave response with the pause switch on or off — both must render without dereferencing a null wave-text result.
- No canary with an adoptable running or PR member, all members unchanged, or no eligible member — each leads to a different next step.
- A `collect` wave with an existing collector record — the collector must not be described as starting again.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261207-202948-fleet-drawer-explain.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Guard the paused-line check when fleetWaveText returns null for no wave, and add drawer tests for paused and unpaused no-wave responses. (evidence: .plans/20261207-202948-fleet-drawer-explain.md:99 and .plans/20261207-202948-fleet-drawer-explain.md:123)
2. Revise the null-canary and same/skipped next-step rules to account for adoption of an existing run, advancing when all members are unchanged, and blocking when no eligible canary remains; add tests for those outcomes. (evidence: apps/dashboard/fleet.mjs:128 and apps/dashboard/fleet.mjs:150)
3. Distinguish a collector that has yet to start from an existing wave.collect record, which causes the next step to finish the wave; test both cases. (evidence: apps/dashboard/fleet.mjs:116 and .plans/20261207-202948-fleet-drawer-explain.md:116)

SHOULD FIX:
1. Use an unknown comparison label when templatesHash is null rather than asserting that the wave is older. (evidence: .plans/20261207-202948-fleet-drawer-explain.md:100)
2. Specify valid browser-test fixture fields, how cases are reloaded, and the test-dashboard ownership check before interaction. (evidence: .plans/20261207-202948-fleet-drawer-explain.md:158 and docs/plans-dashboard.md:469)

ADD THESE EDGE CASES:
- No wave with the pause switch on and off.
- No canary with an adoptable running or PR member, all members unchanged, or no eligible member.
- A collect-stage wave with an existing collector record.

Do not change anything the validation did not flag.
```