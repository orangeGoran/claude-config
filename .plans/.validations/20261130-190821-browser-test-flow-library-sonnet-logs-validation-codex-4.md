## Plan validation (codex): 20261130-190821-browser-test-flow-library-sonnet-logs.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The redaction rule treats every JSON `code` string containing a period as an error code. A one-time authorization code can also contain a period, so it could be saved unredacted in an HTTP response body. The collector retains response bodies, and the plan saves those summaries to disk — `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:104`, `skills/browser-usability-test/scripts/lib.mjs:145` — replace the period heuristic with a conservative rule that cannot preserve authorization codes, and add a test with a dotted authorization code.

### Non-blocking concerns

- [Verification] The plan acknowledges that its unit tests do not prove the integration of `close()` with the new logging functions. The proposed `grep` checks prove that names occur in the file, not that the functions run in the correct order — `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:109` and `:162` — add an integration test where practical, or explicitly retain this as an unverified item until the first pipeline run.
- [Evidence] The performance measurements and November run inventory are outside the repository and cannot be verified by this read-only review — `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:7` and `:36` — retain or link the underlying evidence if those claims need independent review.

### Edge cases the plan should address

- A response body containing a dotted authorization code — it must be redacted even if ordinary dotted error codes are preserved.
- A log whose response body read remains pending at the timeout — the report should make clear that the saved body can be incomplete.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the rule that preserves every dotted JSON code string with a conservative redaction rule that cannot preserve a dotted authorization code. Add a test for a dotted authorization code in a response body. (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:104; skills/browser-usability-test/scripts/lib.mjs:145)

SHOULD FIX:
1. Add an integration test for close() calling the logging functions in the intended order where practical, or explicitly retain that integration as unverified until the first pipeline run. The grep checks establish only that names occur in the file. (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:109 and :162)
2. Retain or link the underlying replay and run-inventory evidence if the performance claims need independent review. (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:7 and :36)

ADD THESE EDGE CASES:
- A response body containing a dotted authorization code must be redacted.
- A response body read still pending at the timeout can leave the saved body incomplete; make that visible in the report.

Do not change anything the validation did not flag.
```