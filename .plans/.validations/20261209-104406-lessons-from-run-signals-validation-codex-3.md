## Plan validation (codex): 20261209-104406-lessons-from-run-signals.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The proposed keys can contain private text despite the fixed-category guarantee. Step 1 keeps arbitrary command basenames, flags, subcommands and tool names; Step 3 accepts any one to four plain words as a decision kind; Step 10 keeps plain words from a status. For example, `./client-secret`, `git confidential`, `needs you: client name:` and `BLOCKED — customer name` can enter a key. The existing status comes directly from report text. — `.plans/20261209-104406-lessons-from-run-signals.md:44`, `.plans/20261209-104406-lessons-from-run-signals.md:113`, `apps/dashboard/insights.mjs:61` — Use fixed allowlists or fixed fallback categories for every source-derived key component, and test plain-word private values as well as formatted secrets.
- [Data preservation] Step 4 says a report with no Timeline clears `needsYou`, while the plan also says a missing report retains the previous value. The prescribed call passes `null` to `needsYouSignals()`, which also returns `null`; without an explicit distinction, a report that becomes unavailable can erase previously recorded signals. — `.plans/20261209-104406-lessons-from-run-signals.md:41`, `.plans/20261209-104406-lessons-from-run-signals.md:116`, `apps/dashboard/insights.mjs:178` — Specify separate handling for a missing report and a present report without a Timeline, including preservation of both the previous list and its `cut` value when the source is missing.

### Non-blocking concerns

- [Coverage] The consumer list omits the watcher test that reads the ledger. It may not need a change, but it should be checked when updating version assumptions. — `apps/dashboard/test/watcher.test.mjs:1988` — Include it in the consumer review.

### Edge cases the plan should address

- Plain alphabetic secrets, customer names and private script names in every source-derived key component — syntax checks alone do not make those values fixed categories.
- A previously read Timeline followed by a missing report, and by a present report without a Timeline — these cases have different preservation rules.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-104406-lessons-from-run-signals.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace arbitrary source-derived command basenames, flags, subcommands, tool names, decision kinds and stopped-reason words with fixed allowlisted categories or fixed fallback categories. Add tests for plain alphabetic secrets, customer names and private script names in each relevant input. Syntax checks alone do not prevent private text from entering keys. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:44, .plans/20261209-104406-lessons-from-run-signals.md:113, apps/dashboard/insights.mjs:61)
2. Specify distinct handling for a missing report and a present report without a Timeline. Preserve both the previous needsYou list and cut value when the report is missing, and test both cases. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:41, .plans/20261209-104406-lessons-from-run-signals.md:116, apps/dashboard/insights.mjs:178)

SHOULD FIX:
1. Include the watcher test in the ledger consumer review and check whether it has version assumptions. (evidence: apps/dashboard/test/watcher.test.mjs:1988)

ADD THESE EDGE CASES:
- Plain alphabetic secrets, customer names and private script names in every source-derived key component.
- A previously read Timeline followed by a missing report, and by a present report without a Timeline.

Do not change anything the validation did not flag.
```