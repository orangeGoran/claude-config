## Plan validation (codex): 20261212-222204-po-review-handoff.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Idempotency] An unsuccessful POST with a network error or 5xx clears `posting` and retries after ten minutes, although GitHub may have accepted the request before the response was lost. This can notify the same PO twice, contrary to D4. — `.plans/20261212-222204-po-review-handoff.md:40`, `.plans/20261212-222204-po-review-handoff.md:140` — Treat an ambiguous POST outcome as unconfirmed and final; reserve retries for failures proven to precede the POST or proven not to have applied. Add a test for a request accepted by GitHub whose response is lost.
- [State machine] The fallback after a multi-reviewer 4xx can span ticks, but the first successful individual request sets `requested`, and the next tick processes only records without `requested`. Remaining reviewers are therefore never attempted. Recovering a later `posting` mark also replaces earlier successful reviewers. — `.plans/20261212-222204-po-review-handoff.md:137`, `.plans/20261212-222204-po-review-handoff.md:139`, `.plans/20261212-222204-po-review-handoff.md:140` — Persist per-reviewer progress and merge recovered outcomes with earlier successes; complete the fallback across ticks without repeating a request. Test more reviewers than the remaining POST budget and a crash between individual requests.
- [Visibility] A pending mark becomes `unconfirmed: true`, but neither the `reviews` response nor the card or issue rendering exposes that state. A crash before the POST can therefore be presented as “review requested,” with no indication that a person must check it. — `.plans/20261212-222204-po-review-handoff.md:40`, `.plans/20261212-222204-po-review-handoff.md:61`, `.plans/20261212-222204-po-review-handoff.md:135` — Expose and render the unconfirmed outcome with an actionable message, and test the crash-before-POST case.

### Non-blocking concerns

- [Reference implementation] The 3h-1 implementation files and their final signatures cannot yet be verified because the predecessor is unmerged. The plan’s base check addresses this at run time, but the mirror and wiring remain unverified in this review. — `.plans/20261212-222204-po-review-handoff.md:28`, `.plans/20261212-222204-po-review-handoff.md:121` — Revalidate against the merged predecessor before implementation.

### Edge cases the plan should address

- A POST succeeds remotely but its response is lost — preserve the one-request guarantee.
- The POST cap interrupts individual-reviewer fallback after a success — finish the remaining reviewers on later ticks.
- The watcher loses its lock after saving a pending mark but before sending — show that the request is unconfirmed.
- A crash occurs during individual-reviewer fallback — retain both previous successes and the pending reviewer.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-222204-po-review-handoff.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Treat an ambiguous POST outcome, including a lost response or a 5xx after the request may have been accepted, as unconfirmed and final. Retry only when the request is proven not to have applied. Add a test where GitHub accepted the request but its response was lost. (evidence: .plans/20261212-222204-po-review-handoff.md:40, .plans/20261212-222204-po-review-handoff.md:140)
2. Persist per-reviewer fallback progress across ticks, including successes, refusals and pending requests. Resume remaining reviewers without repeating successful or ambiguous requests, and merge pending recovery with earlier successes. Test a fallback that exceeds the remaining POST budget and a crash between individual requests. (evidence: .plans/20261212-222204-po-review-handoff.md:137, .plans/20261212-222204-po-review-handoff.md:139, .plans/20261212-222204-po-review-handoff.md:140)
3. Expose unconfirmed requests in the API, sprint card and issue section with an actionable message, and test a crash or lock loss after saving the pending mark but before the POST. (evidence: .plans/20261212-222204-po-review-handoff.md:40, .plans/20261212-222204-po-review-handoff.md:61, .plans/20261212-222204-po-review-handoff.md:135)

SHOULD FIX:
1. Revalidate the reference implementation and wiring against the merged 3h-1 code before implementation; its files and final signatures are not yet available for this review. (evidence: .plans/20261212-222204-po-review-handoff.md:28, .plans/20261212-222204-po-review-handoff.md:121)

ADD THESE EDGE CASES:
- GitHub accepts a POST but its response is lost.
- The POST cap interrupts individual-reviewer fallback after a success.
- The watcher loses its lock after saving a pending mark but before sending.
- A crash during individual-reviewer fallback must retain earlier successes and the pending reviewer.

Do not change anything the validation did not flag.
```