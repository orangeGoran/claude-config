## Plan validation (codex): 20261220-135508-stale-tests-after-direct-commits.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Verification] The diff guard does not see untracked files, although the plan says it fails for any changed non-test, non-plan file — `.plans/20261220-135508-stale-tests-after-direct-commits.md:126` — also inspect untracked files or narrow the claim.
- [Test coverage] The proposed regex assertion tests a directive and a diff hunk in separate strings; it does not exercise the stated case where both occur in one file — `.plans/20261220-135508-stale-tests-after-direct-commits.md:81` and `.plans/20261220-135508-stale-tests-after-direct-commits.md:95` — add a mixed-string assertion.
- [Evidence] The reported test reproduction and current status of PR #422 were not verified in this read-only review — `.plans/20261220-135508-stale-tests-after-direct-commits.md:10` and `.plans/20261220-135508-stale-tests-after-direct-commits.md:15` — a test-line run at the named revision and a current PR status check would establish them.

### Edge cases the plan should address

- A rendered file containing both a diff hunk and a leftover directive — the check must still reject the directive.
- An untracked non-test file in the worktree — `git diff` alone does not report it.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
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
Update the plan at .plans/20261220-135508-stale-tests-after-direct-commits.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Account for untracked non-test files in the scope check, or narrow the claim that git diff detects every changed file. (evidence: .plans/20261220-135508-stale-tests-after-direct-commits.md:126)
2. Add an assertion for a string containing both a diff hunk and a leftover directive; the proposed assertions test them separately. (evidence: .plans/20261220-135508-stale-tests-after-direct-commits.md:81 and .plans/20261220-135508-stale-tests-after-direct-commits.md:95)
3. Confirm the reported reproduction at the named revision and the current status of PR #422 before relying on them; the read-only validation did not verify either. (evidence: .plans/20261220-135508-stale-tests-after-direct-commits.md:10 and .plans/20261220-135508-stale-tests-after-direct-commits.md:15)

ADD THESE EDGE CASES:
- A rendered file contains both a diff hunk and a leftover directive.
- An untracked non-test file exists in the worktree during the scope check.

Do not change anything the validation did not flag.
```