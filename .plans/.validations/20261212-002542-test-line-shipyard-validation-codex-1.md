## Plan validation (codex): 20261212-002542-test-line-shipyard.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data loss] The Settings card opens the test line by clicking `testLineBtn` without checking for unsaved Settings changes. The drawer replaces the same pane, so edited budget, registry, gate or engine values can be lost. The existing Settings flow confirms before leaving for Add project. — [.plans/20261212-002542-test-line-shipyard.md:158](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:158), [panel.js:298](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/settings/panel.js:298), [drawer.js:15](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/fleet/drawer.js:15) — Add a dirty-form confirmation or preserve the form when opening the drawer, and test both choices.
- [Wiring] The plan defines `lineRuns()` in a server-side `.mjs` file but does not wire it to either the endpoint or the browser drawer. The endpoint contract returns tickets, while the drawer must display grouped runs; the Settings card also needs a count of waiting runs. — [.plans/20261212-002542-test-line-shipyard.md:69](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:69), [.plans/20261212-002542-test-line-shipyard.md:153](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:153), [.plans/20261212-002542-test-line-shipyard.md:156](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:156) — Specify where grouping runs, how its result reaches both consumers, and the required imports and registration.
- [Correctness] `waitedMs = now − lowest at` continues to grow after a run starts and measures elapsed time since joining, not how long it waited. The example promises a running row with `waits 0 s`, but tickets have no start timestamp from which to calculate that value. — [.plans/20261212-002542-test-line-shipyard.md:23](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:23), [.plans/20261212-002542-test-line-shipyard.md:153](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:153) — Define and record the time needed for the promised wait metric, or change the displayed metric and example to match the available data; test a running run over time.

### Non-blocking concerns

- [Documentation] The proposed “default cores − 4” description is wrong on smaller machines: the specified formula also takes half the cores and a minimum of one. — [.plans/20261212-002542-test-line-shipyard.md:13](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:13), [.plans/20261212-002542-test-line-shipyard.md:161](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:161) — Document the complete formula or describe the default without an incomplete formula.
- [Dependency] The predecessor has not merged, and the current template still implements slots rather than the named ticket exports. Their final signatures and integration cannot yet be verified; inspect the merged predecessor and its callers before implementation. — [.plans/20261212-002542-test-line-shipyard.md:32](/Users/gorantubic/Workspace/claude-config/.plans/20261212-002542-test-line-shipyard.md:32), [check-slot.mjs:124](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:124).

### Edge cases the plan should address

- A saved budget above the current core count after a machine or configuration change — the effective budget is capped but the saved value remains larger.
- A failed test-line fetch in Settings — the rest of Settings should remain usable and should not submit an unintended budget change.
- A machine with fewer than three cores — the proposed fixed-value route test should choose a valid budget for that machine.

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
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-002542-test-line-shipyard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Protect unsaved Settings changes when the card opens the test-line drawer: confirm before leaving or preserve the form, and test both choices. The proposed button replaces the Settings pane without its existing dirty-form check (evidence: .plans/20261212-002542-test-line-shipyard.md:158; apps/dashboard/features/settings/panel.js:298; apps/dashboard/features/fleet/drawer.js:15).
2. Specify where lineRuns() executes, how grouped runs reach both the drawer and Settings waiting-run count, and all imports and registration. The endpoint currently promises tickets only, with no consumer wired to the new grouping helper (evidence: .plans/20261212-002542-test-line-shipyard.md:69, :153, :156).
3. Make the displayed wait metric match the data: record the necessary start time or change the metric and example, and test a running run over time. now minus join time continues to grow after a run starts (evidence: .plans/20261212-002542-test-line-shipyard.md:23, :153).

SHOULD FIX:
1. Correct the documentation’s default-budget description to include the full formula or avoid the incomplete “cores − 4” formula (evidence: .plans/20261212-002542-test-line-shipyard.md:13, :161).
2. After plan 1 merges, verify the final ticket and budget exports, signatures and callers before implementation; the current template does not yet contain them (evidence: .plans/20261212-002542-test-line-shipyard.md:32; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:124).

ADD THESE EDGE CASES:
- A saved budget exceeds the current machine core count.
- The test-line fetch fails while Settings is open.
- The test machine has fewer than three cores.

Do not change anything the validation did not flag.
```