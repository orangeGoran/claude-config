## Plan validation (codex): 20261130-130003-po-questions.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The watcher passes `plans` to `ticketsToRead()` after archived plans have already been filtered out. As a result, it cannot read questions from archived plans with an open or recently merged PR, despite D7 and the proposed test requiring that behavior — `apps/dashboard/server.mjs:2712`, `.plans/20261130-130003-po-questions.md:155` — retain the complete plan list for question reads and the filtered list for the existing watcher steps.
- [Data integrity] A malformed comment row is skipped and the read is still treated as successful. An incomplete result can therefore establish a baseline or change saved states, losing an answer event or generating a false one — `.plans/20261130-130003-po-questions.md:149`, `.plans/20261130-130003-po-questions.md:141` — fail the entire ticket read on malformed or invalid rows, retain its prior cache and states, and test recovery.
- [Answer matching] The parser accepts every matching token in any trusted unmarked comment, including unrelated discussion or an unquoted repetition of both offered choices. It can record the last token as a PO answer and emit an event without an actual choice — `.plans/20261130-130003-po-questions.md:137`, `.plans/20261130-130003-po-questions.md:138` — define and test an unambiguous answer syntax and treat conflicting tokens for one question as unclear.
- [Recovery] When two questions share a number, the UI instructs the PO to “answer on the question’s own line,” but the planned parser has no syntax that identifies one question; every later matching token remains ambiguous — `.plans/20261130-130003-po-questions.md:38`, `.plans/20261130-130003-po-questions.md:138` — define a supported disambiguation format or provide an actionable recovery path, and test that it resolves the ambiguity.
- [Data integrity] Comment bodies are truncated before marker and answer parsing. A marker after character 4,000 is lost, and a truncated HTML comment or quote can expose text as a false answer — `.plans/20261130-130003-po-questions.md:147`, `.plans/20261130-130003-po-questions.md:137` — preserve enough complete input to parse safely, or detect truncation and fail closed; cover long question and answer comments.

### Non-blocking concerns

- [Verification] The finish-step comment producer is a planned dependency, so its eventual implementation and real GitHub pagination and association behavior are not verified by this reading. Check the merged dependency and the first real run against the specified marker and reply format — `.plans/20261129-085803-pipeline-finish-step.md:160`, `.plans/20261130-130003-po-questions.md:207`.
- [Reliability] The existing watcher deliberately saves state before publishing events, so a crash can lose an event. The plan’s “one event” wording should state that practical limit — `apps/dashboard/server.mjs:2705`, `.plans/20261130-130003-po-questions.md:43`.

### Edge cases the plan should address

- A ticket read fails midway through pagination or contains an invalid row — retain the previous state and retry without emitting an answer.
- A trusted comment mentions both `1A` and `1B`, or mentions a token in unrelated prose — do not guess an answer.
- Two questions have the same number — provide a reply format that can actually select one.
- A question marker or answer occurs beyond the body limit — do not silently lose or invent an answer.
- An answer arrives after its plan moves to `.plans/done/` — the watcher must still read the eligible ticket and emit the event.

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
1. Keep the complete listPlans() result for question reads, while retaining the active-only list for existing watcher steps. Add a watcher test that moves a plan to done and then receives an answer. The current watcher filters archived plans before the proposed insertion point (evidence: apps/dashboard/server.mjs:2712; .plans/20261130-130003-po-questions.md:155).
2. Make a malformed or invalid comment row fail the entire ticket read, preserve its prior cache and saved states, and test retry and recovery. Skipping a row while marking the read successful can establish an incomplete baseline or emit a false event (evidence: .plans/20261130-130003-po-questions.md:149; .plans/20261130-130003-po-questions.md:141).
3. Define and test an unambiguous answer syntax. Do not treat conflicting choices or incidental tokens in trusted discussion as an answer; surface ambiguity instead (evidence: .plans/20261130-130003-po-questions.md:137; .plans/20261130-130003-po-questions.md:138).
4. Define a supported way to identify the intended question when two questions have the same number, or give an actionable recovery path. Test that it resolves the ambiguity; the present instruction to answer on the question’s own line has no corresponding parser behavior (evidence: .plans/20261130-130003-po-questions.md:38; .plans/20261130-130003-po-questions.md:138).
5. Preserve complete input for safe marker and answer parsing, or detect truncated bodies and fail closed. Add tests for markers and answers beyond the limit and truncated HTML comments (evidence: .plans/20261130-130003-po-questions.md:147; .plans/20261130-130003-po-questions.md:137).

SHOULD FIX:
1. Record that the merged finish-step producer and real GitHub pagination and author associations need verification in the first real run (evidence: .plans/20261129-085803-pipeline-finish-step.md:160; .plans/20261130-130003-po-questions.md:207).
2. State that saving watcher state before event publication can lose an event on a crash, matching the existing watcher guarantee (evidence: apps/dashboard/server.mjs:2705; .plans/20261130-130003-po-questions.md:43).

ADD THESE EDGE CASES:
- A ticket read fails midway through pagination or contains an invalid row.
- A trusted comment mentions both choices or includes an incidental answer-shaped token.
- Two questions on one ticket have the same number and need disambiguation.
- A marker or answer occurs beyond the body limit.
- An answer arrives after its plan moves to .plans/done/.

Do not change anything the validation did not flag.
```