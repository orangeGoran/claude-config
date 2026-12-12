## Plan validation (codex): 20261211-215548-test-line-guards.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The guard redirects a runner to the project’s available rows even when those rows run a different test command. The plan explicitly blocks `pytest` in a Vitest project and directs the session to that project’s rows, while claiming the replacement runs the same test. This can leave the requested tests unrun and produce a misleading verification result. — `.plans/20261211-215548-test-line-guards.md:38`, `.plans/20261211-215548-test-line-guards.md:109` — Define how to handle a runner with no equivalent configured row without presenting another suite as its replacement; add tests for the resulting behavior.
- [Parent decision] The guard deliberately lets `playwright test` and `cypress run` pass whenever the end-to-end row is absent, even if other test rows exist. That leaves those runs outside the line, contrary to the parent’s decision that every test command goes through it. — `.plans/20261211-215548-test-line-guards.md:38`, `.plans/20261211-202116-test-line-parent.md:18` — Address the missing-row case without silently allowing the runner, or obtain the owner’s decision on an exception.
- [Correctness] The pass rule accepts any Node script whose path ends in `check-slot.mjs`, rather than the project’s actual line script. A different script with that basename can run tests outside the line while passing the guard. — `.plans/20261211-215548-test-line-guards.md:37`, `.plans/20261211-215548-test-line-guards.md:115` — Resolve and verify the actual project script path, and test a different script with the same basename.

### Non-blocking concerns

- [Verification] The plan schedules real Claude-session checks after the owner’s upgrade; the proposed automated tests only prove the settings shape and direct hook behavior. Pipeline settings and the owner switch therefore remain unverified until those checks run. — `.plans/20261211-215548-test-line-guards.md:126`, `.plans/20261211-215548-test-line-guards.md:159` — Keep the checks visible as open items and record their outcomes.

### Edge cases the plan should address

- A detected runner has no equivalent configured test row; the suggested command must not imply it ran the requested tests.
- A different executable script has the basename `check-slot.mjs`; it must not receive the line-script exemption.
- An end-to-end runner is invoked in a project without an end-to-end row; its behavior needs to match an owner-approved policy.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — plan 1’s future `one` implementation and live Claude integration remain unverified
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — the different-runner consequence is not accounted for
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run — new test files are created by the plan before the commands run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-215548-test-line-guards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how the guard handles a detected runner that has no equivalent configured test row, without presenting a different suite as a replacement for the requested tests. Add tests for that behavior and correct the claim that the named row always runs the same test. (evidence: .plans/20261211-215548-test-line-guards.md:38, .plans/20261211-215548-test-line-guards.md:109)
2. Address end-to-end runners when no end-to-end row exists without silently letting them run outside the line, or obtain the owner’s decision on an exception to the parent’s every-test-command rule. Add tests for the chosen behavior. (evidence: .plans/20261211-215548-test-line-guards.md:38, .plans/20261211-202116-test-line-parent.md:18)
3. Restrict the check-slot exemption to the actual project line script, rather than any script whose path ends in check-slot.mjs. Add a test for a different script with that basename. (evidence: .plans/20261211-215548-test-line-guards.md:37, .plans/20261211-215548-test-line-guards.md:115)

SHOULD FIX:
1. Keep the real Claude chat, pipeline overlay and owner-switch checks as visible open items until their outcomes are recorded. (evidence: .plans/20261211-215548-test-line-guards.md:126, .plans/20261211-215548-test-line-guards.md:159)

ADD THESE EDGE CASES:
- A detected runner has no equivalent configured test row.
- A different script has the basename check-slot.mjs.
- An end-to-end runner is invoked when the end-to-end row is absent.

Do not change anything the validation did not flag.
```