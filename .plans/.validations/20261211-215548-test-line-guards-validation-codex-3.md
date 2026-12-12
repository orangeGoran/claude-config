## Plan validation (codex): 20261211-215548-test-line-guards.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Owner decision] The plan records an unanswered question about read-only Codex reviews but takes option A in the meantime, allowing their test runs outside the line. The parent’s decision 2A says every test command goes through the line; the project rules say not to guess owner decisions. — `.plans/20261211-215548-test-line-guards.md:60`, `.plans/20261211-202116-test-line-parent.md:15`, `AGENTS.md` Plans — Keep the dependent behavior open until the owner decides, and specify which steps can proceed independently.
- [Guard bypass] The fixed self-test pass rule accepts any path matching `.claude/scripts/<name>.selftest.mjs`, rather than the fixed Commands rows. A project test with a matching name can therefore run outside the line, contrary to the guard’s goal. — `.plans/20261211-215548-test-line-guards.md:42`, `.plans/20261211-215548-test-line-guards.md:129` — Pass only the actual registered fixed self-test commands and test an unregistered matching filename.
- [Guard bypass] The wrapper rules skip `env` but specify skipping assignments only before wrappers. Consequently, a common command such as `env CI=1 npm test` is not matched after `env` is removed. — `.plans/20261211-215548-test-line-guards.md:40`, `.plans/20261211-215548-test-line-guards.md:41` — Define assignment handling after `env` and add a test that proves the wrapped runner is blocked.
- [Replacement command] The hook removes shell quotes and joins file words with spaces when constructing its message. An existing test path containing spaces or shell metacharacters would be presented as a different or unsafe command when copied. — `.plans/20261211-215548-test-line-guards.md:39`, `.plans/20261211-215548-test-line-guards.md:44`, `.plans/20261211-215548-test-line-guards.md:76` — Shell-quote each copied path, or use the placeholder whenever a path cannot be safely represented; add tests for spaces and metacharacters.

### Non-blocking concerns

- [Verification] Plan 1 has not yet landed in this checkout, so its `one` suite and the proposed integration with it cannot be verified against implemented code. — `.plans/20261211-215548-test-line-guards.md:7`, `skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:74` — Recheck these assumptions against plan 1’s merged implementation before this plan runs.

### Edge cases the plan should address

- A fixed self-test filename that is not a registered Commands row — it must not receive the exemption.
- Assignments following `env`, including multiple assignments — the runner must still be detected.
- Existing test paths with spaces, quotes, or shell metacharacters — the suggested command must preserve the path safely.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-215548-test-line-guards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Do not select option A for the unanswered read-only Codex review question. Keep the dependent behavior open until the owner decides, and identify the steps that can proceed independently. (evidence: .plans/20261211-215548-test-line-guards.md:60; .plans/20261211-202116-test-line-parent.md:15; AGENTS.md Plans)
2. Restrict the self-test exemption to the actual registered fixed Commands rows, and test that an unregistered matching filename is blocked. (evidence: .plans/20261211-215548-test-line-guards.md:42, .plans/20261211-215548-test-line-guards.md:129)
3. Handle environment assignments following the env wrapper, and test that commands such as env CI=1 npm test are blocked. (evidence: .plans/20261211-215548-test-line-guards.md:40, .plans/20261211-215548-test-line-guards.md:41)
4. Shell-quote copied file paths in replacement commands, or use the placeholder when a path cannot be safely represented; test paths with spaces and shell metacharacters. (evidence: .plans/20261211-215548-test-line-guards.md:39, .plans/20261211-215548-test-line-guards.md:44, .plans/20261211-215548-test-line-guards.md:76)

SHOULD FIX:
1. Recheck the one suite and its integration against plan 1’s merged implementation before this plan runs; it is not present in the current checkout. (evidence: .plans/20261211-215548-test-line-guards.md:7; skills/bootstrap-project/templates/core/dot-claude/scripts/check-slot.mjs:74)

ADD THESE EDGE CASES:
- An unregistered filename matching the fixed self-test naming pattern.
- Multiple environment assignments following env.
- Existing test paths with spaces, quotes, or shell metacharacters.

Do not change anything the validation did not flag.
```