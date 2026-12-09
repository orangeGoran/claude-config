## Plan validation (codex): 20261209-132816-run-usage-subagent-attribution.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Attribution] The proposed `toolRow` and `ownerOf` maps use tool-use IDs without session scope. A matching ID in another session can resolve an otherwise missing parent, move tokens to the wrong session and phase, and suppress the unresolved-parent warning. The existing `agentRow` is also keyed only by ID, but the plan explicitly requires session-scoped links. — `.plans/20261209-132816-run-usage-subagent-attribution.md:82`, `.claude/scripts/run-usage.mjs:245`, `.claude/scripts/run-usage.mjs:288` — Key both maps and every lookup by session ID plus tool-use ID, and test collisions across sessions.
- [Verification] The entry-marker test specifies `skill-6-finish/SKILL.md` and `skill-3-test/SKILL.md` paths, but the proposed matcher accepts only paths containing `.claude/skills/`. The finish read therefore cannot start `ship` as the test expects. — `.plans/20261209-132816-run-usage-subagent-attribution.md:81`, `.plans/20261209-132816-run-usage-subagent-attribution.md:103` — Use accepted full relative paths in the fixture, including for the later reference read.

### Non-blocking concerns

- [Permissions] The optional real-log evidence step calls `git worktree list`, which has no matching checked-in allow rule. The evidence step can be skipped if access fails, but a headless run may prompt before it can record that outcome. — `.plans/20261209-132816-run-usage-subagent-attribution.md:86`, `.claude/settings.json:4` — Use an already permitted way to identify the checkout or add an appropriate rule.
- [Unverified evidence] The historical counts, real-log expected table and template byte equality were not independently verified within this read-only review. The specified real-log check and template `diff` commands would provide that evidence.

### Edge cases the plan should address

- Identical tool-use IDs in two sessions, including an ID held only by another session’s transcript — the parent walk must stay in the originating session.
- A step-skill reference read after a marker, using a path that actually matches `ENTRY_READS` — this proves the preflight guard prevents a row change.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-132816-run-usage-subagent-attribution.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Scope toolRow and ownerOf keys and all parent-walk lookups to session ID plus tool-use ID. Add tests for collisions across sessions, including a parent ID found only in another session. (Evidence: .plans/20261209-132816-run-usage-subagent-attribution.md:82; .claude/scripts/run-usage.mjs:245 and :288.)
2. Change the entry-marker test fixture to use accepted .claude/skills/<name>/SKILL.md paths for the finish entry read and later reference read, so it tests the specified matcher and guard. (Evidence: .plans/20261209-132816-run-usage-subagent-attribution.md:81 and :103.)

SHOULD FIX:
1. Give the optional real-log evidence step a headless-permitted way to find the main checkout, or add an appropriate allow rule for git worktree list. (Evidence: .plans/20261209-132816-run-usage-subagent-attribution.md:86; .claude/settings.json:4.)

ADD THESE EDGE CASES:
- Identical tool-use IDs across sessions must not resolve a transcript to another session.
- A later step-skill reference read must use a matching path and leave the current row unchanged.

Do not change anything the validation did not flag.
```