## Plan validation (codex): 20261217-145346-ab-round-1-same-plan.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Verification] `node apps/ab-test/ab.mjs status` has no headless allow rule. The listed rules allow check-slot and selected commands, but no `ab.mjs` command — [.claude/settings.json:4](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:4), [.claude/scripts/auto-pipeline.sh:82](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:82), [plan:250](/Users/gorantubic/Workspace/claude-config/.plans/20261217-145346-ab-round-1-same-plan.md:250) — the pipeline can stop at verification. Remove this command from the headless verification section or provide an applicable allow rule and command registration.

- [Wiring] The plan expects `codexRunUsage()` results to identify rollout files for prompt filtering and test-time parsing, but its session records contain only step and token fields — [run-stats.mjs:85](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/insights/run-stats.mjs:85), [run-stats.mjs:123](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/insights/run-stats.mjs:123), [plan:149](/Users/gorantubic/Workspace/claude-config/.plans/20261217-145346-ab-round-1-same-plan.md:149) — the proposed filtering and command extraction cannot be implemented from that return value. Specify how to retain or independently discover the matching rollout paths, and test both uses.

- [Quota] The judge checks quota only before starting its Codex review, while the parent requires checks every five minutes during a run and a stop on quota hold — [parent plan:21](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113912-pipeline-ab-test-parent.md:21), [plan:153](/Users/gorantubic/Workspace/claude-config/.plans/20261217-145346-ab-round-1-same-plan.md:153), [side-b.mjs:145](/Users/gorantubic/Workspace/claude-config/apps/ab-test/side-b.mjs:145) — a review can consume quota for up to 30 minutes after the threshold is reached. Add the periodic check and process-group stop, with a resumable quota outcome and tests.

- [Data integrity] `side-a` writes the same metrics file without a lock, and `judge` independently reads and rewrites it — [plan:99](/Users/gorantubic/Workspace/claude-config/.plans/20261217-145346-ab-round-1-same-plan.md:99), [plan:149](/Users/gorantubic/Workspace/claude-config/.plans/20261217-145346-ab-round-1-same-plan.md:149), [plan:153](/Users/gorantubic/Workspace/claude-config/.plans/20261217-145346-ab-round-1-same-plan.md:153) — concurrent calls or a later `side-a` rerun can discard judged quality; concurrent judges can also replace the same judge copy. Use the existing sandbox lock for these mutations and define rerun behavior that preserves or explicitly invalidates quality.

- [Results] The report selects the newest B run with a plan, including a run stopped by quota or otherwise incomplete — [plan:156](/Users/gorantubic/Workspace/claude-config/.plans/20261217-145346-ab-round-1-same-plan.md:156), [parent plan:21](/Users/gorantubic/Workspace/claude-config/.plans/20261216-113912-pipeline-ab-test-parent.md:21) — an incomplete result can replace a valid comparison and affect the stop rule. Select a completed, judged run with the intended plan, and make the stop rule indeterminate when required evidence is missing.

### Non-blocking concerns

- [Status] A’s `leak: null` prints `no leak`, although it was not measured — [ab.mjs:82](/Users/gorantubic/Workspace/claude-config/apps/ab-test/ab.mjs:82), [plan:81](/Users/gorantubic/Workspace/claude-config/.plans/20261217-145346-ab-round-1-same-plan.md:81). Print `n/a` for an unmeasured leak scan.
- [References] The temporary `/tmp/abcost/` scripts are present in this environment, but their continued availability is not guaranteed — [plan:89](/Users/gorantubic/Workspace/claude-config/.plans/20261217-145346-ab-round-1-same-plan.md:89). Put the necessary behavior in the plan so implementation does not depend on temporary files.
- [Measurement] The historical transcript formats, candidate data and prior test outcomes have not been independently verified within this read-only review. Inspect representative source records during implementation and label missing or unmeasured values rather than treating them as zero.

### Edge cases the plan should address

- A judge retry after a failed or interrupted Codex review leaves an existing review directory — define safe replacement or resume behavior.
- Hidden test paths with the same basename can overwrite each other’s TAP output — use unique paths.
- Missing plan-window boundaries, unmeasured Codex usage, zero test counts, and incomplete reviews must not produce a misleading `go` decision.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-145346-ab-round-1-same-plan.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove `node apps/ab-test/ab.mjs status` from headless verification, or provide an applicable allow rule and command registration. No current headless allow rule matches it. (evidence: .claude/settings.json:4, .claude/scripts/auto-pipeline.sh:82, .plans/20261217-145346-ab-round-1-same-plan.md:250)
2. Specify how side A discovers or retains Codex rollout paths for slug filtering and command parsing; `codexRunUsage()` returns token summaries without paths or prompts. Add tests for both uses. (evidence: apps/dashboard/features/insights/run-stats.mjs:85, apps/dashboard/features/insights/run-stats.mjs:123, .plans/20261217-145346-ab-round-1-same-plan.md:149)
3. Add periodic quota checks during the Codex review, stop its process group on a quota hold, and define and test the resumable outcome. (evidence: .plans/20261216-113912-pipeline-ab-test-parent.md:21, apps/ab-test/side-b.mjs:145, .plans/20261217-145346-ab-round-1-same-plan.md:153)
4. Protect side-a and judge mutations with the existing sandbox lock, and define reruns so judged quality is preserved or explicitly invalidated. Cover concurrent calls and judge-copy replacement. (evidence: .plans/20261217-145346-ab-round-1-same-plan.md:99, .plans/20261217-145346-ab-round-1-same-plan.md:149, .plans/20261217-145346-ab-round-1-same-plan.md:153)
5. Select a completed, judged B run with the intended plan for the report. Exclude quota-stopped and incomplete runs, and make the stop rule indeterminate when required evidence is missing. (evidence: .plans/20261216-113912-pipeline-ab-test-parent.md:21, .plans/20261217-145346-ab-round-1-same-plan.md:156)

SHOULD FIX:
1. Print `n/a` for A's unmeasured leak scan instead of `no leak`. (evidence: apps/ab-test/ab.mjs:82, .plans/20261217-145346-ab-round-1-same-plan.md:81)
2. Specify the required behavior of the temporary analysis scripts in the plan so implementation does not depend on their continued presence. (evidence: .plans/20261217-145346-ab-round-1-same-plan.md:89)
3. Verify representative historical transcript formats and source records during implementation, and label missing measurements as unknown. (evidence: .plans/20261217-145346-ab-round-1-same-plan.md:49, .plans/20261217-145346-ab-round-1-same-plan.md:149)

ADD THESE EDGE CASES:
- Retry after an interrupted or failed Codex review with an existing review directory.
- Hidden test files with identical basenames must retain separate TAP output.
- Missing plan-window boundaries, unmeasured Codex usage, zero test counts, and incomplete reviews must not produce a misleading `go` decision.

Do not change anything the validation did not flag.
```