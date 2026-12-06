## Plan validation (codex): 20261206-153317-check-slots.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decisions] The plan selects the slot location and count and directs that they be recorded as owner decisions, but the parent lists both as open decisions — `.plans/20261206-114057-parallel-runs-parent.md:40`, `.plans/20261206-153317-check-slots.md:36`, `.plans/20261206-153317-check-slots.md:138` — implementation would take decisions reserved for the owner. Ask the owner and record only the answers received.
- [Concurrency] A slot file is created with `wx` and then contains a PID, while a non-numeric file is deleted as stale — `.plans/20261206-153317-check-slots.md:62`, `.plans/20261206-153317-check-slots.md:126` — another caller can observe the file before its PID is written, delete it, and acquire the same slot. Stale deletion can also race with replacement. Specify an acquisition and reclamation protocol that preserves ownership under concurrent callers, with a concurrent test.
- [Process lifecycle] Signal handling stops only the immediate spawned child and releases the slot after that child exits — `.plans/20261206-153317-check-slots.md:127` — a package manager can leave its test-runner descendants alive, allowing a new suite into the released slot while the old suite still consumes resources. Specify and test termination of the owned process tree before release.
- [Shards] Shards divide the `<workers>` replacement, but the plan does not set `CHECK_SLOT_WORKERS` per shard — `.plans/20261206-153317-check-slots.md:15`, `.plans/20261206-153317-check-slots.md:127` — commands that use the documented environment variable can each use the full allocation. Set the child environment to the per-shard worker count and test it.

### Non-blocking concerns

- [Reference implementation] The solver-web slot implementation could not be verified at the referenced neighboring path — `.plans/20261206-153317-check-slots.md:70` — provide an accessible path or make the required behavior self-contained in this plan.
- [Verification] The planned first-run check observes the wrapper’s output, but does not prove that a real runner obeyed its worker limit — `.plans/20261206-153317-check-slots.md:180` — distinguish that observation from verification of runner behavior.

### Edge cases the plan should address

- Simultaneous acquisition and stale reclamation — both must retain the configured pool limit.
- A killed wrapper with a still-running descendant — the slot must not be reused while that suite continues.
- More shards than allocated workers — the minimum of one worker per shard can exceed the allocation.
- Different `CHECK_SLOTS` values among callers sharing a pool — callers can otherwise disagree about the pool limit.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261206-153317-check-slots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Ask the owner to decide where the slot sits and its count. Record only answers received; do not move recommendations into the parent as owner decisions. (evidence: .plans/20261206-114057-parallel-runs-parent.md:40, .plans/20261206-153317-check-slots.md:36, .plans/20261206-153317-check-slots.md:138)
2. Specify a slot acquisition and stale-reclamation protocol that cannot delete a newly created or replaced live slot, and add a concurrent acquisition and reclamation test. (evidence: .plans/20261206-153317-check-slots.md:62, .plans/20261206-153317-check-slots.md:126)
3. Specify how signals terminate the owned process tree and ensure it has stopped before releasing the slot; test a suite that starts a descendant. (evidence: .plans/20261206-153317-check-slots.md:127)
4. Set CHECK_SLOT_WORKERS to the per-shard worker allocation for each shard and test the child environment. (evidence: .plans/20261206-153317-check-slots.md:15, .plans/20261206-153317-check-slots.md:127)

SHOULD FIX:
1. Provide an accessible path to the solver-web reference implementation or describe the required behavior fully in the plan. (evidence: .plans/20261206-153317-check-slots.md:70)
2. Distinguish seeing the wrapper's output from proving that a real runner obeys its worker limit. (evidence: .plans/20261206-153317-check-slots.md:180)

ADD THESE EDGE CASES:
- Simultaneous acquisition and stale reclamation.
- A killed wrapper with a still-running descendant.
- More shards than allocated workers.
- Callers sharing a pool with different CHECK_SLOTS values.

Do not change anything the validation did not flag.
```