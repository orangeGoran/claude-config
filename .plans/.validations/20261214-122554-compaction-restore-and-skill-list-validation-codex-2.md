## Plan validation (codex): 20261214-122554-compaction-restore-and-skill-list.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Parsing] The proposed `byHand` check searches the entire step text for `(owner, by hand)`. Step 3 of this plan contains that phrase as an example, so the hook would classify the step itself as owner-only and skip it after compaction. — [.plans/20261214-122554-compaction-restore-and-skill-list.md:87](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:87) — Restrict the marker to the step’s opening instruction and add a case where it appears in explanatory text.
- [Budget] The plan calculates available space in JSON characters but cuts plan text with `cut()`, which counts raw characters. Quotes, backslashes and line endings can expand during JSON encoding, causing `postJson()` to cut the output despite the stated guarantee. — [.plans/20261214-122554-compaction-restore-and-skill-list.md:89](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:89), [compact-hooks.mjs:292](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:292) — Budget and truncate every inserted part using its JSON-encoded length, including separators and notes.
- [Rules] The index may omit the `Hard rules` entry when it exceeds its budget, while `PLAN_RULE` still instructs the session to read that section’s range. The session can therefore lack the range it is required to read. — [.plans/20261214-122554-compaction-restore-and-skill-list.md:89](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:89), [.plans/20261214-122554-compaction-restore-and-skill-list.md:90](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:90) — Reserve the `Hard rules` range in the output or give an explicit fallback to locate it, and test an index that exceeds its budget.

### Non-blocking concerns

- [Verification] The claimed Claude Code behavior and savings cannot be verified by reading this repository. The plan identifies a later transcript-based measurement; retain it as an unverified outcome until that measurement is made. — [.plans/20261214-122554-compaction-restore-and-skill-list.md:130](/Users/gorantubic/Workspace/claude-config/.plans/20261214-122554-compaction-restore-and-skill-list.md:130)

### Edge cases the plan should address

- A step contains `(owner, by hand)` in a quoted example or continuation line — it must remain eligible for automatic implementation.
- A long section index places `Hard rules` beyond the index budget — the restore instructions still need a usable range or fallback.
- Escape-heavy plan text and a nearly full head — the complete JSON must fit without cutting the step’s recovery instruction.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261214-122554-compaction-restore-and-skill-list.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Restrict the owner-by-hand marker to the opening instruction of a step, rather than searching its entire text. Add a test proving a quoted or explanatory occurrence does not mark the step by hand; this plan's own step 3 contains such an occurrence. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:87)
2. Specify JSON-encoded-length budgeting and truncation for all inserted plan parts, separators and cut notes, so escape-heavy text cannot make postJson() cut the recovery instructions. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:89; skills/bootstrap-project/templates/core/dot-claude/scripts/compact-hooks.mjs:292)
3. Guarantee that the Hard rules range survives index truncation, or provide an explicit fallback to locate it. Add a test with an index that exceeds its budget. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:89; .plans/20261214-122554-compaction-restore-and-skill-list.md:90)

SHOULD FIX:
1. Keep Claude Code skill hiding and the expected savings identified as unverified until the planned transcript-based measurement establishes them. (evidence: .plans/20261214-122554-compaction-restore-and-skill-list.md:130)

ADD THESE EDGE CASES:
- An owner-by-hand marker in a quoted example or continuation line.
- A section index that exceeds its budget before the Hard rules entry.
- Escape-heavy plan text with a nearly full output head.

Do not change anything the validation did not flag.
```