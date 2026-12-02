## Plan validation (codex): 20261130-190821-browser-test-flow-library-sonnet-logs.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The redaction specification allows alphanumeric OAuth authorization codes in JSON bodies through: it redacts a JSON `code` only when it is 4–8 digits. Response bodies are saved in the new log, so such a code can reach a file and the report — `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:104`, `skills/browser-usability-test/scripts/lib.mjs:137` — define a safe treatment for authentication response bodies and add a test with an alphanumeric authorization code.
- [Integration] Moving HTTP entries into the log immediately also moves the 429 throttle signal earlier. `launch()` checks `log.throttled` to stop before a fallback login; the plan does not explicitly preserve that classification at response time or test the guard — `skills/browser-usability-test/scripts/lib.mjs:150`, `skills/browser-usability-test/scripts/lib.mjs:290`, `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:101` — specify and test immediate throttle classification independently of the body read.
- [Project rules] The changelog rules require the changelog validator to pass, but the plan’s verification commands omit it — `changelog.d/AGENTS.md:8`, `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:163` — add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification.

### Non-blocking concerns

- [Verification] The benchmark and subagent command-permission history are outside the repository, so their claims are not verified by this review — `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:16`, `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:36` — retain the planned first-run observation and record its results.
- [Integration] The plan acknowledges that unit tests do not prove `close()` invokes the new logging functions; the `grep` checks prove only that names appear in the file — `.plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:151` — add a behavior-level test if the browser dependency can be isolated, or retain this as an explicit open verification item.

### Edge cases the plan should address

- A 429 response whose body never resolves — the login guard must still see the throttle immediately.
- An alphanumeric authorization code in a JSON response — it must not be persisted or copied into a report.
- A `flows/` directory that exists but cannot be read — define whether profile resolution continues and how the error is reported.
- A second `close()` call while the first is still running — define whether it waits for the first close to finish.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define a safe treatment for authentication response bodies so alphanumeric OAuth authorization codes cannot be saved or reported, and add a redaction test for one. The current rule redacts JSON code values only when they are 4–8 digits. (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:104; skills/browser-usability-test/scripts/lib.mjs:137)
2. Specify that a matching 429 is added to the throttle signal immediately when its response arrives, independently of its body read, and test that the launch guard can see it when the body never resolves. (evidence: skills/browser-usability-test/scripts/lib.mjs:150; skills/browser-usability-test/scripts/lib.mjs:290; .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:101)
3. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to How to verify. (evidence: changelog.d/AGENTS.md:8; .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:163)

SHOULD FIX:
1. Keep the benchmark and subagent-permission claims identified as external evidence and record the outcome of the first pipeline run. (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:16; .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:36)
2. Add a behavior-level test for close() logging if the browser dependency can be isolated, or retain it as an explicit open verification item. (evidence: .plans/20261130-190821-browser-test-flow-library-sonnet-logs.md:151)

ADD THESE EDGE CASES:
- A matching 429 whose response body never resolves.
- An alphanumeric authorization code in a JSON response.
- An existing flows/ directory that cannot be read.
- A second close() call while the first is still running.

Do not change anything the validation did not flag.
```