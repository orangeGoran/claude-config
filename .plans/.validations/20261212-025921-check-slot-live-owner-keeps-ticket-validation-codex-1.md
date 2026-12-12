## Plan validation (codex): 20261212-025921-check-slot-live-owner-keeps-ticket.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Edge case] The proposed live-owner check bypasses both the start-time requirement and `sameProcess()` when `staleMs` exceeds two hours and the file age is between two hours and `staleMs` — `.plans/20261212-025921-check-slot-live-owner-keeps-ticket.md:67`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:137` — a live reused PID or a PID-only file can keep an old ticket despite the stated two-hour rule — apply the two-hour start-time and identity checks before the `ageMs <= staleMs` grace branch, and add tests with `staleMs` greater than two hours.
- [Verification] The `grep` command checks only that the age-check line exists; it succeeds if the line remains before the live-owner check — `.plans/20261212-025921-check-slot-live-owner-keeps-ticket.md:110` — it cannot fail on the ordering defect it claims to verify — replace it with an allowed check that exits nonzero when the order is wrong, or remove it and rely on a test that fails for the wrong order.

### Non-blocking concerns

- [Documentation] The plan calls an owner “proven” when a start value exists, but explicitly retains `sameProcess()` behavior that accepts a missing `ps` result — `.plans/20261212-025921-check-slot-live-owner-keeps-ticket.md:27`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:159` — describe this as the existing fallback rather than a verified start-time match.

### Edge cases the plan should address

- A live PID with a missing or mismatched start time, a ticket older than two hours, and `staleMs` greater than the ticket age — the proposed grace branch currently retains it.
- A live PID with a recorded start time when `ps` returns no result — document and test the intended existing fallback.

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
Update the plan at .plans/20261212-025921-check-slot-live-owner-keeps-ticket.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Change the proposed isStale() order so that a file older than two hours must name a start time and pass sameProcess(), even when staleMs is greater than the file age. Add tests for both missing and mismatched start times under that condition. (evidence: .plans/20261212-025921-check-slot-live-owner-keeps-ticket.md:67; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:137)
2. Replace the grep verification with an allowed check that exits nonzero when the age check precedes the live-owner check, or remove it and rely on a test that fails for the wrong order. The current grep succeeds whenever the line exists. (evidence: .plans/20261212-025921-check-slot-live-owner-keeps-ticket.md:110)

SHOULD FIX:
1. Describe the missing-ps-result case as the existing fallback, rather than a verified start-time match. (evidence: .plans/20261212-025921-check-slot-live-owner-keeps-ticket.md:27; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:159)

ADD THESE EDGE CASES:
- A live PID with a missing or mismatched start time, a ticket older than two hours, and staleMs greater than the ticket age.
- A live PID with a recorded start time when ps returns no result; test the intended existing fallback.

Do not change anything the validation did not flag.
```