## Plan validation (codex): 20261207-212429-quota-guard.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None found.

### Non-blocking concerns

- [Edge case] The freshness checks accept timestamps in the future: `now - at` is negative and therefore passes both age limits. A clock correction or malformed saved reading could keep a hold or make an event appear fresh longer than intended. Bound future timestamps or define how they are handled. — `.plans/20261207-212429-quota-guard.md:146`, `.plans/20261207-212429-quota-guard.md:156`
- [Verification] The real account switch, Keychain access and Anthropic API behavior cannot be verified by this read-only review. The plan’s fake API tests cover the integration shape; a manual account-switch check would prove the live behavior. — `.plans/20261207-212429-quota-guard.md:220`

### Edge cases the plan should address

- A usage timestamp or `apiAt` is in the future after a clock change — define whether it is rejected or treated as current, and test that choice.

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
Update the plan at .plans/20261207-212429-quota-guard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Define how quota readings and API timestamps in the future are handled, and add tests for that behavior. The current age comparisons accept future timestamps as fresh. (evidence: .plans/20261207-212429-quota-guard.md:146, .plans/20261207-212429-quota-guard.md:156)
2. Record that the live account switch, Keychain access and real usage API behavior require a manual check; the automated tests use a throwaway HOME and fake API. (evidence: .plans/20261207-212429-quota-guard.md:220)

ADD THESE EDGE CASES:
- A usage timestamp or apiAt is in the future after a clock change.

Do not change anything the validation did not flag.
```