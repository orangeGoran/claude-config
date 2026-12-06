## Plan validation (codex): 20261206-151536-handoff-default.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The plan knowingly leaves the run without a liveness guard between sessions. During that gap, a resume can start another session while the original launcher also starts its next session — [.plans/20261206-151536-handoff-default.md:40](/Users/gorantubic/Workspace/claude-config/.plans/20261206-151536-handoff-default.md:40), [apps/dashboard/server.mjs:566](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:566) — both sessions can change the same worktree and report or repeat later side effects. Keep one authoritative run lock across the entire chain, make resume and dashboard liveness honor it, and test a resume attempted during a cut.

### Non-blocking concerns

- None.

### Edge cases the plan should address

- A launcher dies while holding the chain’s liveness lock — a later resume must distinguish a stale lock from a live run without allowing two owners.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-151536-handoff-default.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add one authoritative liveness lock held across the entire session chain. Make both resume and dashboard liveness honor it, and add a test that attempts a resume during a cut and proves that only one session can continue. The current gap permits two sessions to work in the same worktree and report. (evidence: .plans/20261206-151536-handoff-default.md:40; apps/dashboard/server.mjs:566)

SHOULD FIX:
None.

ADD THESE EDGE CASES:
- A launcher dies while holding the chain lock: a later resume must recognize a stale lock without allowing two live owners.

Do not change anything the validation did not flag.
```