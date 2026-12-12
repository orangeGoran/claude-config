## Plan validation (codex): 20261211-215548-test-line-guards.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Detection] Step 2 exempts a segment whenever *any* word names `check-slot.mjs`. Thus `npm test check-slot.mjs` passes even though it runs a bare test command. The exemption must recognize an actual invocation of the wrapper, not an argument. Add a regression test. — `.plans/20261211-215548-test-line-guards.md:113` — the guard can be bypassed.
- [Replacement command] Step 2 treats every non-option argument that is not a runner word as a file. For `pnpm exec vitest run src/orders.test.ts`, this can include `run`; option values and suite selectors can also be mistaken for paths. Plan 1’s `one` command requires existing paths, so the proposed replacement may fail or run different tests. Define runner-aware argument extraction and a safe fallback when the original selection cannot be preserved; test the resulting command. — `.plans/20261211-215548-test-line-guards.md:113`, `.plans/20261211-202116-test-line.md:151`.
- [Configuration] When `testScoped` is set but `test` is empty, the guard remains active, yet a fileless `npm test` is directed to `check-slot.mjs full`, which has no configured command. Likewise, an e2e-only project is exempted entirely. Specify behavior for each available-row combination and ensure every suggested row exists. — `.plans/20261211-215548-test-line-guards.md:37`, `.plans/20261211-215548-test-line-guards.md:114`.
- [Detection] Replacing every quoted word with a sentinel hides executable commands and file paths, such as `"npm" test` and `node --test "src/a.test.mjs"`. The latter cannot produce the promised same-file replacement. Preserve shell word values while distinguishing quoted arguments from command text, and add cases for quoted command words and paths. — `.plans/20261211-215548-test-line-guards.md:112`.

### Non-blocking concerns

- [Integration] The plan assumes project hooks remain active alongside the pipeline’s generated settings, but its tests inspect the rendered entry rather than a real Claude session with the run overlay. Verify that integration during the owner check. — `.plans/20261211-215548-test-line-guards.md:101`, `.plans/20261211-215548-test-line-guards.md:159`.
- [Dependency] Plan 1 has not landed in this checkout, so its `one` interface and resulting rendered rows cannot yet be verified against implementation. Recheck them after the stated dependency merges. — `.plans/20261211-215548-test-line-guards.md:7`.

### Edge cases the plan should address

- Runner options with separate values, quoted or spaced paths, and selectors that are not files — the replacement must preserve the intended test selection.
- A wrapper filename appearing as an argument to a bare runner — it must not disable detection.
- Configurations with only `testScoped` or only `testE2e` — the message must never direct the session to an unavailable row.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — plan 1’s future interface is not yet verifiable
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code — real run-overlay integration remains unverified
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-215548-test-line-guards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Exempt only an actual check-slot.mjs invocation, not any segment containing that filename as an argument. Add a regression test such as `npm test check-slot.mjs`. (evidence: .plans/20261211-215548-test-line-guards.md:113)
2. Define runner-aware extraction of file arguments and a safe fallback when a test selection cannot be preserved. Test that the suggested replacement executes the intended selection, including the pnpm/vitest example and options with values. (evidence: .plans/20261211-215548-test-line-guards.md:113; .plans/20261211-202116-test-line.md:151)
3. Specify behavior for projects with only testScoped or only testE2e configured. Never suggest an unavailable full, one or e2e row; add tests for each configuration. (evidence: .plans/20261211-215548-test-line-guards.md:37; .plans/20261211-215548-test-line-guards.md:114)
4. Preserve quoted shell word values while distinguishing arguments from executable command text. Add tests for quoted command words and quoted file paths. (evidence: .plans/20261211-215548-test-line-guards.md:112)

SHOULD FIX:
1. Include an owner check that the project hook runs with the pipeline's generated settings overlay. (evidence: .plans/20261211-215548-test-line-guards.md:101; .plans/20261211-215548-test-line-guards.md:159)
2. Recheck plan 1's implemented one interface and rendered rows after its merge. (evidence: .plans/20261211-215548-test-line-guards.md:7)

ADD THESE EDGE CASES:
- Runner options with separate values, quoted or spaced paths, and selectors that are not files.
- A wrapper filename appearing as an argument to a bare test runner.
- Projects with only testScoped or only testE2e configured.

Do not change anything the validation did not flag.
```