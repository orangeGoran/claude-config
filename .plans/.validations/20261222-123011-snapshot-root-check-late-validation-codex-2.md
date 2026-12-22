## Plan validation (codex): 20261222-123011-snapshot-root-check-late.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Retry and expiry] A timeout result can expire before the next offer sees it. The plan drops bad results after 30 seconds, but the wrapper’s offer gap is configurable and has no corresponding upper bound. With a long gap or a delayed retry, each offer can start another slow check and receive 204, so the promised patch fallback may never occur — `.plans/20261222-123011-snapshot-root-check-late.md:98`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1284` — retain a timeout outcome until an eligible retry can use it, or specify another bounded fallback, and test a retry after the retention period.
- [Deadline] The 10-second race stops waiting for `checkRoot()` but does not stop its work. `checkRoot()` awaits `projectEntriesOf()`, which iterates through projects and can start further origin lookups after the deadline; the race does not cancel that loop — `.plans/20261222-123011-snapshot-root-check-late.md:99`, `apps/dashboard/features/test-workers/routes.mjs:422`, `apps/dashboard/features/test-workers/routes.mjs:453` — propagate the deadline through project enumeration so an expired check starts no further lookups, without cancelling shared lookups needed by other offers. Test a lookup released after the deadline and verify that no later lookup starts.
- [Test reliability] The short-deadline tests use real git for origin lookup before reaching the held root check. A loaded machine can take more than the proposed 50 ms, causing an `ahead` offer to return 204 before the test reaches the intended branch — `.plans/20261222-123011-snapshot-root-check-late.md:119`, `.plans/20261222-123011-snapshot-root-check-late.md:126`, `apps/dashboard/AGENTS.md:26` — prewarm the project lookup with a long deadline or control the non-held git calls, and synchronize the test on the root check starting.
- [Contract] The proposed snapshot rule says the wrapper offers again after a 204 without distinguishing `ahead` offers. An `ahead` 204 ends the pre-line offers and the parts join the local line; it does not retry that offer after the gap — `.plans/20261222-123011-snapshot-root-check-late.md:112`, `skills/bootstrap-project/references/contracts.md:114`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:974` — state the two behaviors separately in the contract and guide.

### Non-blocking concerns

- [Documentation] The guide should qualify the statement that a late `ahead` root check goes as a patch: the book can reserve that patch only when an eligible worker has patch capability. A snapshot-only worker does not fit the patch spec — `apps/dashboard/features/test-workers/book.mjs:102`, `.plans/20261222-123011-snapshot-root-check-late.md:111`.
- [Evidence] The historical load measurements and the diagnosis of the 12:18 jobs were not independently verified in this read-only review. Reproducing the measurement or inspecting the relevant runtime evidence would establish them; the plan already identifies the timeout itself as unobserved.

### Edge cases the plan should address

- A retry arrives after the bad-result retention period, including when `CHECK_SLOT_OFFER_GAP_MS` is longer than that period.
- A root check reaches its deadline while it is enumerating several registered projects; shared lookups may still be useful to another offer.
- An `ahead` offer encounters a late project lookup, and a late root check has only a snapshot-capable worker available.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [ ] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [ ] Docs: current state only respected
- [ ] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261222-123011-snapshot-root-check-late.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Ensure a root-check timeout reaches an eligible retry even when the retry arrives after the 30-second bad-result retention period. Specify a bounded fallback and a test for a late retry; the wrapper's offer gap is configurable. (evidence: .plans/20261222-123011-snapshot-root-check-late.md:98; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:1284)
2. Propagate the root-check deadline through project enumeration so an expired check starts no further origin lookups. Preserve lookups shared with other offers, and test a lookup released after the deadline. (evidence: .plans/20261222-123011-snapshot-root-check-late.md:99; apps/dashboard/features/test-workers/routes.mjs:422; apps/dashboard/features/test-workers/routes.mjs:453)
3. Make the short-deadline tests independent of real origin-lookup speed: prewarm the project lookup with a long deadline or control the non-held git calls, and synchronize on the root check starting before asserting its outcome. (evidence: .plans/20261222-123011-snapshot-root-check-late.md:119; .plans/20261222-123011-snapshot-root-check-late.md:126; apps/dashboard/AGENTS.md:26)
4. Distinguish waiting offers from ahead offers in the snapshot contract and guide: a waiting offer can retry after the gap, while an ahead 204 ends the pre-line offers and the parts join the local line. (evidence: .plans/20261222-123011-snapshot-root-check-late.md:112; skills/bootstrap-project/references/contracts.md:114; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:974)

SHOULD FIX:
1. Qualify the guide's patch-fallback wording for an ahead offer: a worker must be eligible to take a patch; a snapshot-only worker cannot take that spec. (evidence: .plans/20261222-123011-snapshot-root-check-late.md:111; apps/dashboard/features/test-workers/book.mjs:102)

ADD THESE EDGE CASES:
- A retry arrives after the bad-result retention period, including with a long CHECK_SLOT_OFFER_GAP_MS.
- A root check expires while enumerating registered projects, while another offer still needs a shared lookup.
- An ahead offer has a late project lookup, or a late root check with only a snapshot-capable worker available.

Do not change anything the validation did not flag.
```