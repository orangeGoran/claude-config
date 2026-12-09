## Plan validation (codex): 20261209-132913-codex-review-steps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] A resumed verify session can start while the previous Codex process is still writing. The proposed tree check runs only after the new call, so the old process can write after that check or race with crash recovery; it does not guarantee the stated “no silent overwrite” outcome. — `.plans/20261209-132913-codex-review-steps.md:36`, `.plans/20261209-132913-codex-review-steps.md:186`, `.plans/20261209-132913-codex-review-steps.md:190` — Add a way to establish that the previous writer has stopped before recovery or another review starts, and cover the crash/resume race.
- [Project rules] The plan puts the new engine endpoints directly in `server.mjs` unless another plan merges first. Dashboard rules require an area’s endpoints to live in a route module, regardless of that other plan’s merge order. — `apps/dashboard/AGENTS.md:6`, `.plans/20261209-132913-codex-review-steps.md:34`, `.plans/20261209-132913-codex-review-steps.md:152` — Specify a route module and its context wiring for both merge orders.

### Non-blocking concerns

- [Verification] The plan relies on text tests and later manual measurement for the Codex review and recovery behavior. Those tests cannot establish that the sandbox enforces the stated network restriction or that recovery works in a real interrupted run. — `.plans/20261209-132913-codex-review-steps.md:239` — Define a controlled behavioral verification for the first upgraded run, including an interrupted revert check.

### Edge cases the plan should address

- A prior Codex process writes after the resumed session’s tree check — a one-time comparison cannot detect a later write.
- A crash occurs after the report records a revert check but before the production edit — recovery must distinguish that state from an applied edit without guessing. The existing recovery instruction assumes the edit needs reversal. — `skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:22`, `skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:43`

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261209-132913-codex-review-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Prevent a resumed test review or crash recovery from starting until the previous Codex writer is known to have stopped. Add coverage for a previous writer that remains active after the new session’s tree check; a one-time tree comparison cannot prevent a later write. (evidence: .plans/20261209-132913-codex-review-steps.md:36, .plans/20261209-132913-codex-review-steps.md:186, .plans/20261209-132913-codex-review-steps.md:190)
2. Put the engine endpoints in a dashboard route module with its context dependencies and registration, for both merge orders of the launch-routes plan. (evidence: apps/dashboard/AGENTS.md:6, .plans/20261209-132913-codex-review-steps.md:34, .plans/20261209-132913-codex-review-steps.md:152)

SHOULD FIX:
1. Define a controlled behavioral verification for the first upgraded run, including sandbox restrictions and an interrupted revert check. The planned text tests do not exercise those behaviors. (evidence: .plans/20261209-132913-codex-review-steps.md:239)

ADD THESE EDGE CASES:
- A previous Codex process writes after the resumed session’s tree check.
- A crash happens after the revert-check report entry is written but before the production edit; recovery must distinguish this from an applied edit without guessing. (evidence: skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:22, skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:43)

Do not change anything the validation did not flag.
```