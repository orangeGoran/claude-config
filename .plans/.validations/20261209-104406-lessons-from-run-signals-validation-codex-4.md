## Plan validation (codex): 20261209-104406-lessons-from-run-signals.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The proposed shape rules can store credentials in lesson keys. For example, `npm sk-test-0000` preserves the second word as a subcommand, and `tool --hunter2-test` preserves the long flag. The stopped-reason and Timeline-kind rules also retain arbitrary lower-case words. These rules do not establish the plan’s claim that credentials cannot fit the permitted forms — `.plans/20261209-104406-lessons-from-run-signals.md:44`, `.plans/20261209-104406-lessons-from-run-signals.md:114`, `.plans/20261209-104406-lessons-from-run-signals.md:116`, `.plans/20261209-104406-lessons-from-run-signals.md:124` — secrets can persist in the run log and appear in command output. Use fixed allowlists or another design that cannot retain arbitrary input values, and add adversarial tests for each key source.

### Non-blocking concerns

- [Verification] The claim that each result line contains only its own turn’s denials is based on private run logs and cannot be verified under this review’s limits — `.plans/20261209-104406-lessons-from-run-signals.md:42`, `.plans/20261209-104406-lessons-from-run-signals.md:174`. Verify it against an authoritative format contract or documented, sanitized evidence; otherwise document the assumption and its effect on counts.
- [Documentation] The plan adds the Commands row during the run but defers its bootstrap source entry to a manual owner action — `.plans/20261209-104406-lessons-from-run-signals.md:130`, `.plans/20261209-104406-lessons-from-run-signals.md:131`. Keep that outstanding action explicit in the run report so a later bootstrap upgrade does not silently remove the row.

### Edge cases the plan should address

- Credentials that look like valid command names, subcommands, flags, Timeline kinds or stopped-reason words — format checks alone do not identify their meaning.
- A repeated denial ID across result lines with cumulative versus per-turn denial arrays — the count depends on the source format’s actual semantics.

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
Update the plan at .plans/20261209-104406-lessons-from-run-signals.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the arbitrary input retained in refused-command, Timeline-kind and stopped-reason keys with fixed allowlists or another design that cannot retain credentials. Add adversarial tests for credentials that match the accepted command, subcommand, long-flag and lower-case-word forms; update the privacy claims and examples to match. For example, the current rules retain `sk-test-0000` from `npm sk-test-0000` and `--hunter2-test` from `tool --hunter2-test`. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:44, .plans/20261209-104406-lessons-from-run-signals.md:114, .plans/20261209-104406-lessons-from-run-signals.md:116, .plans/20261209-104406-lessons-from-run-signals.md:124)

SHOULD FIX:
1. Verify the per-turn semantics of result-line permission_denials against an authoritative format contract or documented, sanitized evidence; otherwise state the assumption and its effect on counts. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:42, .plans/20261209-104406-lessons-from-run-signals.md:174)
2. Keep the deferred manual bootstrap entry explicit in the run report so the Commands row is not silently lost on a later bootstrap upgrade. (evidence: .plans/20261209-104406-lessons-from-run-signals.md:130, .plans/20261209-104406-lessons-from-run-signals.md:131)

ADD THESE EDGE CASES:
- Credentials that match the accepted forms for command names, subcommands, flags, Timeline kinds and stopped-reason words.
- Repeated denial IDs when result-line denial arrays are cumulative versus per-turn.

Do not change anything the validation did not flag.
```