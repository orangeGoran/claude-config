## Plan validation (codex): 20261210-102246-big-file-read-rule.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Error handling] The plan says a log write error must allow the read, but Step 1 ignores the error and Step 2 expects a refusal — `.plans/20261210-102246-big-file-read-rule.md:39`, `.plans/20261210-102246-big-file-read-rule.md:127`, `.plans/20261210-102246-big-file-read-rule.md:128` — the implementation and test cannot both meet the stated fail-open decision — make the write-error behavior and test agree with that decision.
- [Data safety] The new `map` command reads and atomically replaces the whole shared report without coordinating with other report writers — `.plans/20261210-102246-big-file-read-rule.md:129`, `skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:764`, `skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:794` — concurrent writes can each read an older report and the later rename can erase the other writer’s Timeline or map changes. Define coordination for all writers of the shared report and test concurrent updates.
- [Edge cases] The map line format rejects paths containing spaces, although the hook applies to files in any project — `.plans/20261210-102246-big-file-read-rule.md:129`, `.plans/20261210-102246-big-file-read-rule.md:133` — those files cannot receive the promised map entry. Define an unambiguous encoding or parsing scheme that supports valid paths, and test the round trip.

### Non-blocking concerns

- [Contract] Cutting `file` to 1,000 characters does not by itself guarantee a JSON line below 4,096 bytes: UTF-8 encoding, JSON escaping, and the other fields add bytes — `.plans/20261210-102246-big-file-read-rule.md:55`, `.plans/20261210-102246-big-file-read-rule.md:61` — specify a byte-aware bound and test multibyte and escaped input.
- [Verification] Claude Code’s execution of the hook and whether a ranged read permits a later edit remain unverified by this read-only review; the plan correctly defers these to the first upgraded run — `.plans/20261210-102246-big-file-read-rule.md:139`, `.plans/20261210-102246-big-file-read-rule.md:164` — retain those checks as open items.

### Edge cases the plan should address

- A log destination that cannot be created or written — the documented fail-open behavior needs one consistent result.
- Concurrent map, Timeline, and other report updates — all successful updates must survive.
- Paths with spaces, Unicode, or characters requiring JSON escaping — map lookup and log records must remain valid and bounded.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-102246-big-file-read-rule.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make a log write failure allow the read, as the stated fail-open decision requires, and change the conflicting implementation and test instructions to match. (evidence: .plans/20261210-102246-big-file-read-rule.md:39, .plans/20261210-102246-big-file-read-rule.md:127, .plans/20261210-102246-big-file-read-rule.md:128)
2. Define coordination for all writers of the shared run report so a concurrent map, Timeline, or other update cannot erase another successful update; add a concurrency test. Atomic rename alone does not coordinate read-modify-write operations. (evidence: .plans/20261210-102246-big-file-read-rule.md:129, skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:764, skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:794)
3. Define an unambiguous map format and lookup that support valid paths containing spaces, and add a round-trip test. The proposed \S+ path rejects them. (evidence: .plans/20261210-102246-big-file-read-rule.md:129, .plans/20261210-102246-big-file-read-rule.md:133)

SHOULD FIX:
1. Specify and test a byte-aware bound for the complete serialized log line, including UTF-8, JSON escaping, and all fields; a 1,000-character path alone does not establish a 4,096-byte limit. (evidence: .plans/20261210-102246-big-file-read-rule.md:55, .plans/20261210-102246-big-file-read-rule.md:61)

ADD THESE EDGE CASES:
- An unwritable log destination.
- Concurrent map, Timeline, and other report updates.
- Paths with spaces, Unicode, and JSON-escaped characters.

Do not change anything the validation did not flag.
```