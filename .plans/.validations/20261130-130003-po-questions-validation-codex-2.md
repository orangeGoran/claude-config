## Plan validation (codex): 20261130-130003-po-questions.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Answer parsing] The proposed answer-line regex does not accept the plan’s example `1B, the finance team sorts by amount`: the comma is neither followed by another answer token nor allowed by the final lookahead — `.plans/20261130-130003-po-questions.md:137` — a valid PO reply stays open — allow punctuation after the token list and retain tests for both prose and multiple tokens.
- [Answer validation] A full-id token targets a question without the option and kind checks applied to numbered tokens — `.plans/20261130-130003-po-questions.md:138` — an invalid option can become an answer and generate an event — apply the same eligibility checks to both forms and test invalid choices and information-only questions.
- [Watcher integration] `questionsFor()` mirrors `triageFor()`, which starts a refresh when the cache is stale, while the watcher separately owns refreshes and baseline updates — `.plans/20261130-130003-po-questions.md:151`, `apps/dashboard/server.mjs:2030` — a ledger request can refresh the shared cache between watcher ticks, bypass the intended pool, and change which data the watcher observes — make ledger reads cache-only and specify a single bounded refresh owner.
- [Watcher latency] The stated two-minute bound is per project, but `watchTick()` processes projects sequentially — `.plans/20261130-130003-po-questions.md:40`, `apps/dashboard/server.mjs:2851` — several slow projects can delay all other watcher work for many minutes — set a tick-wide bounded budget or otherwise prevent comment reads from blocking unrelated watcher work, and cover multiple slow projects.

### Non-blocking concerns

- [Owner decision] The plan records a decision on the parent issue — `.plans/20261130-130003-po-questions.md:33` — the parent now records that decision as made by this plan, but the owner’s authorization to settle that particular question cannot be verified from the files alone. Confirm that authorization with the planning conversation.
- [External behavior] Real GitHub pagination and author associations are not verified by the proposed stand-in tests — `.plans/20261130-130003-po-questions.md:202` — retain the planned first real-run check.

### Edge cases the plan should address

- A full-id reply with an option absent from the question, or targeting an information-only question — neither should create an answer event.
- Several projects with slow or timed-out comment reads — unrelated watcher work should still make progress.
- A ledger request while a watcher refresh is due or in flight — it should not start an independent refresh or alter event detection.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261130-130003-po-questions.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Fix the answer-line parser so `1B, the finance team sorts by amount` is accepted while multiple-token lines remain supported; retain tests for both forms. The proposed lookahead rejects the comma in this example. (evidence: .plans/20261130-130003-po-questions.md:137)
2. Apply the same question-kind and option eligibility checks to full-id replies as to numbered replies; add tests showing invalid options and information-only questions cannot produce answer events. (evidence: .plans/20261130-130003-po-questions.md:138)
3. Make ledger reads cache-only and designate one bounded refresh owner, so a ledger request cannot independently refresh the cache or interfere with watcher baseline and event detection. (evidence: .plans/20261130-130003-po-questions.md:151; apps/dashboard/server.mjs:2030)
4. Bound comment-reading work across the whole watcher tick, or otherwise prevent slow comment reads across sequential projects from delaying unrelated watcher work; add a multi-project timeout test. (evidence: .plans/20261130-130003-po-questions.md:40; apps/dashboard/server.mjs:2851)

SHOULD FIX:
1. Confirm in the planning conversation that the owner authorized D1's decision on the parent issue; the repository alone does not establish that authorization. (evidence: .plans/20261130-130003-po-questions.md:33)
2. Keep the first real-run check for GitHub pagination and author associations, which the stand-in cannot verify. (evidence: .plans/20261130-130003-po-questions.md:202)

ADD THESE EDGE CASES:
- A full-id reply with an invalid option or targeting an information-only question.
- Several projects whose comment reads are slow or time out.
- A ledger request while a watcher refresh is due or in flight.

Do not change anything the validation did not flag.
```