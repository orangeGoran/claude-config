## Plan validation (codex): 20261203-205827-conductor-go.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] D8 allows a second pull while the first holds the root, but represents both pulls with one `'pull'` map entry. When either pull finishes and releases that entry, a push can start while the other pull is still running. `pullRoot()` is called from more than one flow — [plan:54](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:54), [server.mjs:2962](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2962), [server.mjs:3828](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3828) — this defeats the lock around the commit and push sequence. Count concurrent pulls or serialize them, and test that a push remains blocked until the last pull finishes.
- [Recovery] D2 promises that a go survives a fresh session, but the plan explicitly leaves the ledger’s first-256-KB limit in place — [plan:35](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:35), [server.mjs:1709](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:1709) — new go notes can be absent from the ledger returned to the new session, so approved pending steps can be lost. Provide bounded, durable recovery of the current go and its step state, and test recovery after the ledger exceeds the limit.
- [Trust record] D6 writes the hash before the exclusive plan-file write and continues if the record write fails — [plan:51](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:51), [server.mjs:2221](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2221) — an existing record for the same slug can survive a failed record update, and a failed `wx` write can leave a newly written record associated with a pre-existing file. The claimed safe fallback is therefore not guaranteed. Define a collision-safe sequence that never grants trust to a file the Confirm did not create, including record-write and plan-write failures; test both.

### Non-blocking concerns

- [Verification] The plan relies on a real model to interpret approval and resume work, but the proposed real-go check is optional and happens after merge — [plan:185](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:185), [plan:195](/Users/gorantubic/Workspace/claude-config/.plans/20261203-205827-conductor-go.md:195). Record this as an unverified behavior until an owner-run check demonstrates it.

### Edge cases the plan should address

- Two overlapping pulls finish in either order while a push is waiting — the root must remain locked until both have finished.
- A fresh conductor session starts after go notes fall beyond the ledger read limit — it must recover approved, completed and waiting steps.
- A jump slug already has a trust record or plan file, and either write fails — the existing file must not acquire trust from the failed Confirm.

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
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the per-root lock to count concurrent pulls or serialize them, so a push stays blocked until every pull finishes. Add a test with overlapping pulls and a waiting push. (evidence: .plans/20261203-205827-conductor-go.md:54; apps/dashboard/server.mjs:2962; apps/dashboard/server.mjs:3828)
2. Provide bounded, durable recovery of the current go and its approved, completed and waiting steps when the ledger exceeds its read limit. Add a fresh-session recovery test beyond that limit. (evidence: .plans/20261203-205827-conductor-go.md:35; apps/dashboard/server.mjs:1709)
3. Define a collision-safe jump-plan and trust-record write sequence that cannot trust a pre-existing file when either write fails. Add tests for an existing record, an existing plan file, a failed record write and a failed exclusive plan write. (evidence: .plans/20261203-205827-conductor-go.md:51; apps/dashboard/server.mjs:2221)

SHOULD FIX:
1. State that real-model interpretation and resumption of a go remain unverified until the owner runs the proposed real-go check. (evidence: .plans/20261203-205827-conductor-go.md:185; .plans/20261203-205827-conductor-go.md:195)

ADD THESE EDGE CASES:
- Two overlapping pulls finish in either order while a push waits.
- A fresh session starts after go notes fall beyond the ledger read limit.
- A jump slug already has a trust record or plan file when a write fails.

Do not change anything the validation did not flag.
```