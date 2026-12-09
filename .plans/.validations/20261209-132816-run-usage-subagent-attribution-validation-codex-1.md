## Plan validation (codex): 20261209-132816-run-usage-subagent-attribution.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Attribution] Treating every Read of `skill-3-test/SKILL.md` as a new test phase misclassifies finish work. The finish skill explicitly reads that file for a browser test after a merge, while the parent plan counts finish in `ship` — [.claude/skills/skill-6-finish/SKILL.md:102](/Users/gorantubic/Workspace/claude-config/.claude/skills/skill-6-finish/SKILL.md:102), [.plans/20261209-132816-run-usage-subagent-attribution.md:79](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132816-run-usage-subagent-attribution.md:79). Limit Read markers to the appropriate fresh-session entry or otherwise preserve the active phase for later reference reads; add a regression test for finish reading the test skill.
- [Headless permissions] Both `cmp` verification commands lack an allow rule. The proposed `cp` commands also lack one: the existing `cp` rule permits only sources under `.plans/` — [.plans/20261209-132816-run-usage-subagent-attribution.md:83](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132816-run-usage-subagent-attribution.md:83), [.plans/20261209-132816-run-usage-subagent-attribution.md:124](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132816-run-usage-subagent-attribution.md:124), [.claude/settings.json:28](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:28), [.claude/scripts/auto-pipeline.sh:325](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:325). A headless run can stop at these commands. Use permitted commands or add appropriately scoped allow rules and list the affected files.
- [Verification] The plan assumes the real-log CLI check can read the main checkout and its transcripts, but the fixed run settings grant access to the main checkout’s `.plans/auto-runs/` only; they do not establish access to the external transcript directory — [.plans/20261209-132816-run-usage-subagent-attribution.md:84](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132816-run-usage-subagent-attribution.md:84), [.claude/scripts/auto-pipeline.sh:333](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:333), [.claude/scripts/run-usage.mjs:545](/Users/gorantubic/Workspace/claude-config/.claude/scripts/run-usage.mjs:545). Define an allowed, reproducible check or explicitly treat unavailable transcripts as a skip with a report note; otherwise the expected attribution cannot be verified in the run.

### Non-blocking concerns

- [Evidence] The historical counts, sample log output and exact `$23.07` expectation were not independently verified within this read-only review. Reproduce them during the plan run when the log and transcripts are available.
- [Diagnostics] The planned warning says transcripts have “no parent call in the log,” but unresolved cycles and the depth limit can also produce that warning — [.plans/20261209-132816-run-usage-subagent-attribution.md:80](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132816-run-usage-subagent-attribution.md:80). Use wording that covers unresolved parent chains.

### Edge cases the plan should address

- A step skill is read for reference after another phase has started — it must not move subsequent work into the referenced step.
- A parent chain has a missing intermediate transcript or exceeds five levels — retain its tokens and describe the unresolved attribution accurately.
- Repeated or conflicting agent IDs across sessions — define whether joins are scoped to a session so one session cannot take another’s parent.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-132816-run-usage-subagent-attribution.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Prevent a later reference Read of a step skill from changing the active phase, especially when finish reads skill-3-test for a browser test. Add a regression test that keeps this work in ship. (evidence: .claude/skills/skill-6-finish/SKILL.md:102; .plans/20261209-132816-run-usage-subagent-attribution.md:79)
2. Replace the proposed cp and cmp commands with permitted commands, or add appropriately scoped headless allow rules and list their affected files. (evidence: .plans/20261209-132816-run-usage-subagent-attribution.md:83; .plans/20261209-132816-run-usage-subagent-attribution.md:124; .claude/settings.json:28; .claude/scripts/auto-pipeline.sh:325)
3. Make the real-log check reproducible with permitted access to both the log and transcripts, or explicitly skip it with a report note when transcripts are unavailable. (evidence: .plans/20261209-132816-run-usage-subagent-attribution.md:84; .claude/scripts/auto-pipeline.sh:333; .claude/scripts/run-usage.mjs:545)

SHOULD FIX:
1. Change the unresolved-attribution warning so it also accurately describes cycles and parent chains stopped by the depth limit. (evidence: .plans/20261209-132816-run-usage-subagent-attribution.md:80)
2. Reproduce the historical measurements and exact real-log expectation during the run when the required log and transcripts are available. (evidence: .plans/20261209-132816-run-usage-subagent-attribution.md:15; .plans/20261209-132816-run-usage-subagent-attribution.md:84)

ADD THESE EDGE CASES:
- A step skill is read for reference after another phase has started.
- A parent chain has a missing intermediate transcript or exceeds five levels.
- Repeated or conflicting agent IDs occur across sessions; define session scoping for joins.

Do not change anything the validation did not flag.
```