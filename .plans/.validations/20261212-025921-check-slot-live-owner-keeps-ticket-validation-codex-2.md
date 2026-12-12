## Plan validation (codex): 20261212-025921-check-slot-live-owner-keeps-ticket.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Tests] The plan says the existing `sameProcess and reclaim` test covers the `ps`-returns-no-start-time fallback, but that test skips when `startOf(process.pid)` returns null and tests only a missing saved start, a matching start, and a different start — `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs:268` on branch `auto/20261211-202116-test-line` — Correct the coverage claim and add a deterministic fallback test if that behavior needs explicit protection.
- [Breaking changes] The consumer list omits the repository’s `.claude/scripts/check-slot.mjs` copy, which has its own `isStale` implementation and direct use in slot counting — `.claude/scripts/check-slot.mjs:137`, `.claude/scripts/check-slot.mjs:337` — List it as a temporarily unchanged sibling and retain the after-merge upgrade step.

### Edge cases the plan should address

- A saved start time exists but `ps` cannot return the current start time — the plan relies on the fallback retaining the ticket, but the stated existing test does not exercise that branch.
- An age exactly equal to two hours — the proposed `>` comparison keeps the existing boundary; an explicit case would protect that choice.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-025921-check-slot-live-owner-keeps-ticket.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Correct the claim that the existing sameProcess test covers a failure to obtain the current start time; add a deterministic test of that fallback if it needs explicit protection. The existing test skips when startOf(process.pid) is null and tests other cases. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.selftest.mjs:268 on branch auto/20261211-202116-test-line)
2. List the repository’s .claude/scripts/check-slot.mjs as a temporarily unchanged sibling implementation and retain the after-merge upgrade step. (evidence: .claude/scripts/check-slot.mjs:137 and .claude/scripts/check-slot.mjs:337)

ADD THESE EDGE CASES:
- A saved start time exists but ps cannot return the current start time.
- The file age is exactly two hours, preserving the existing > boundary.

Do not change anything the validation did not flag.
```