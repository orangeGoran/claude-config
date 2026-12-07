## Plan validation (codex): 20261207-093511-unit-suite-reruns.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Tests] The proposed success fixtures contradict the selection rule: `a.js` produces a one-character key, and the duplicate `SKILL.md` fixture produces the one-character key `x`; keys shorter than three characters find no test. The first fixture can also hit the half-of-all-tests fallback unless it supplies enough other test files. — `.plans/20261207-093511-unit-suite-reruns.md:38`, `.plans/20261207-093511-unit-suite-reruns.md:39`, `.plans/20261207-093511-unit-suite-reruns.md:137`, `.plans/20261207-093511-unit-suite-reruns.md:141` — The required assertions cannot pass under the specified implementation. Use keys of at least three characters and specify enough unrelated test files for each successful scoped case.

- [Test selection] A text match on a changed file’s name does not establish that all tests affected by that file are selected. A test may reach it through another module, or match the key incidentally, while other dependent tests do not contain the key. — `.plans/20261207-093511-unit-suite-reruns.md:38`, `.plans/20261207-093511-unit-suite-reruns.md:39` — The gate can report a passing scoped run while omitting a broken dependent test. Define a reliable coverage or dependency mapping, or fall back to the full suite when complete coverage cannot be established; add a test for indirect dependencies and incidental matches.

### Non-blocking concerns

- [Verification] The plan’s post-upgrade check depends on real pipeline runs; the proposed unit tests verify rendered instructions but cannot prove that a model follows the gate correctly. — `.plans/20261207-093511-unit-suite-reruns.md:164` — Keep the first upgraded runs open until both scoped and full fallback paths have been observed.

### Edge cases the plan should address

- A changed file reached through an intermediate module, with a different test that mentions its name incidentally — the name match must not be treated as proof that all affected tests ran.
- Successful scoped fixtures with fewer than three matching-key characters or with the selected set at least half the suite — the expected result must agree with the fallback rules.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-093511-unit-suite-reruns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Correct the scoped-selection success fixtures to use name keys of at least three characters and specify enough unrelated test files to stay below the half-suite fallback. The current a.js and skills/x/SKILL.md examples contradict the selection rules. (evidence: .plans/20261207-093511-unit-suite-reruns.md:38, .plans/20261207-093511-unit-suite-reruns.md:39, .plans/20261207-093511-unit-suite-reruns.md:137, .plans/20261207-093511-unit-suite-reruns.md:141)
2. Replace the filename-text heuristic as proof of complete affected-test coverage with a reliable coverage or dependency mapping, or require a full-suite fallback when complete coverage cannot be established. Add cases for an indirect dependency and an incidental name match. (evidence: .plans/20261207-093511-unit-suite-reruns.md:38, .plans/20261207-093511-unit-suite-reruns.md:39)

SHOULD FIX:
1. Keep the first upgraded runs open until both the scoped path and the full fallback have been observed; rendered-text assertions do not prove the model follows the gate. (evidence: .plans/20261207-093511-unit-suite-reruns.md:164)

ADD THESE EDGE CASES:
- A changed file reached through an intermediate module, while a different test mentions its name incidentally.
- Scoped fixtures whose key is shorter than three characters or whose selected tests reach half the suite.

Do not change anything the validation did not flag.
```