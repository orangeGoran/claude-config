## Plan validation (codex): 20261207-123013-run-slot-wait-and-hold.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Headless permissions] The browser test requires a new `git worktree` of `origin/main`, but the run settings have no allow rule for `git worktree` — [.plans/20261207-123013-run-slot-wait-and-hold.md:169](/Users/gorantubic/Workspace/claude-config/.plans/20261207-123013-run-slot-wait-and-hold.md:169), [.claude/settings.json:5](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:5), [.claude/scripts/auto-pipeline.sh:288](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:288) — the headless run can stop at the browser-test setup — specify an allowed way to obtain the old code, or add a suitably scoped allow rule with the change.

### Non-blocking concerns

- [Reason accuracy] `slotWhy` applies the last server-wide gate result to every eligible row for up to the freshness interval. A recent check does not prove that the gate is still closed, or that it is the reason a particular plan waits — [.plans/20261207-123013-run-slot-wait-and-hold.md:119](/Users/gorantubic/Workspace/claude-config/.plans/20261207-123013-run-slot-wait-and-hold.md:119), [server.mjs:5103](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:5103) — label it as the last checked gate state or define a stronger per-plan check.
- [Documentation] The plan adds the tunable `DASH_GATE_FRESH_MS` but does not add it to the dashboard’s Environment table — [.plans/20261207-123013-run-slot-wait-and-hold.md:61](/Users/gorantubic/Workspace/claude-config/.plans/20261207-123013-run-slot-wait-and-hold.md:61) — document its default and effect.
- [Verification limit] The reported open-ticket state and real machine behavior were not verified: this review is limited to repository reads. A current issue query and the planned browser test would verify them.

### Edge cases the plan should address

- A hold arrives while the queue is awaiting its gate or launcher checks — verify the final synchronous hold check prevents an unmarked item from starting, while a marked item still follows the retry rule.
- A gate result becomes outdated before its freshness interval expires — avoid presenting it as a definitive current cause.
- A plan has a hold and its file is archived or removed — establish how stale metadata is handled if a plan with the same slug returns.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261207-123013-run-slot-wait-and-hold.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify an allowed way for the headless browser test to obtain the old code, or add a suitably scoped allow rule for creating its worktree. The proposed git worktree setup has no matching run permission. (evidence: .plans/20261207-123013-run-slot-wait-and-hold.md:169, .claude/settings.json:5, .claude/scripts/auto-pipeline.sh:288)

SHOULD FIX:
1. Label slotWhy as the last checked gate state or define a stronger per-plan check, because a fresh server-wide result does not prove the current reason for each plan. (evidence: .plans/20261207-123013-run-slot-wait-and-hold.md:119, apps/dashboard/server.mjs:5103)
2. Add DASH_GATE_FRESH_MS, its default and its effect to the dashboard Environment documentation. (evidence: .plans/20261207-123013-run-slot-wait-and-hold.md:61)

ADD THESE EDGE CASES:
- A hold arrives during queue awaits: verify the final check prevents an unmarked start and preserves the marked-item retry behavior.
- A gate result becomes outdated before its freshness interval expires.
- A held plan is archived or removed, then a plan with the same slug returns.

Do not change anything the validation did not flag.
```