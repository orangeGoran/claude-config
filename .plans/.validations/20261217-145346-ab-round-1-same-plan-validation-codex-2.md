## Plan validation (codex): 20261217-145346-ab-round-1-same-plan.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Public data] The plan records a private user-specific filesystem path in its description of the background output files — `.plans/20261217-145346-ab-round-1-same-plan.md:50`; the public-repo rule is at `AGENTS.md:18` — remove the identifying path and retain a generic example.
- [Correctness] The stop rule counts a ticket based on statuses and reviews without requiring measured token totals or a usable hidden-test result. The plan also permits a missing plan session and zero hidden files — `.plans/20261217-145346-ab-round-1-same-plan.md:66`, `:161`, `:168`; `runStats()` can return null or unmeasured usage at `apps/dashboard/features/insights/run-stats.mjs:140` — incomplete evidence can produce a misleading stop or go result. Require complete, finite measurements and a nonzero test denominator before a ticket counts; otherwise report it as undecided.
- [Test results] The judge treats any output without `# pass` as one load failure, without distinguishing a test load failure from a failed test-line invocation — `.plans/20261217-145346-ab-round-1-same-plan.md:168`; `check-slot.mjs` also returns early for infrastructure and argument errors at `.claude/scripts/check-slot.mjs:1080` and `:1108` — a broken runner can be reported as a shape failure and excluded from the behavior pass rate. Inspect the exit status and validate the TAP output; mark infrastructure failures as unjudged and test that case.
- [Measurement] `findPlanSession()` filters transcripts by their *current* modification time between the slug time and run start — `.plans/20261217-145346-ab-round-1-same-plan.md:67`, `:160` — a planning chat continued after launch is excluded even when it contains the correct historical write, so its plan usage is lost. Search eligible transcripts without an upper bound on current modification time and filter the events themselves by timestamp; add a continued-session test.

### Non-blocking concerns

- [Verification] The hand-run `/tmp/abcost/*.mjs` reference implementations cannot be verified under the skill’s repository-reading limits — `.plans/20261217-145346-ab-round-1-same-plan.md:100` — verify the stated logic against those files during implementation, or provide a repository-accessible specification.
- [Release note] The changelog rules require the validator to print `PASS`, but the plan’s verification commands omit it — `changelog.d/AGENTS.md:8`, `.plans/20261217-145346-ab-round-1-same-plan.md:266` — add the allowed changelog validation command.
- [Documentation] The roadmap edit replaces the old plan-count sentence but leaves the preceding “3–5 merged tickets” description, which conflicts with the six-ticket round — `docs/roadmap.md:70`, `.plans/20261217-145346-ab-round-1-same-plan.md:180` — update the whole line to the current scope.

### Edge cases the plan should address

- A plan transcript changes after the pipeline starts — its historical planning window must remain discoverable.
- A hidden-test runner exits before producing valid TAP — do not classify infrastructure failure as a product failure.
- Missing or unmeasured tokens, zero hidden tests, and an empty behavior denominator — these must not count toward the round-two decision.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-145346-ab-round-1-same-plan.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the user-specific filesystem path and use a generic example. (evidence: .plans/20261217-145346-ab-round-1-same-plan.md:50; AGENTS.md:18)
2. Require complete, finite token measurements and a usable hidden-test result with a nonzero behavior denominator before a ticket counts in the stop rule; report missing or unmeasured data as undecided. Add tests for these cases. (evidence: .plans/20261217-145346-ab-round-1-same-plan.md:66, :161, :168; apps/dashboard/features/insights/run-stats.mjs:140)
3. Check the hidden-test runner exit status and validate TAP before classifying failures. Mark runner or infrastructure errors as unjudged, and test that case. (evidence: .plans/20261217-145346-ab-round-1-same-plan.md:168; .claude/scripts/check-slot.mjs:1080, :1108)
4. Find planning transcripts even when they were modified after run start, and filter their events by timestamp. Add a test for a planning session continued after launch. (evidence: .plans/20261217-145346-ab-round-1-same-plan.md:67, :160)

SHOULD FIX:
1. Make the hand-run reference logic independently verifiable during implementation, or provide a repository-accessible specification. (evidence: .plans/20261217-145346-ab-round-1-same-plan.md:100)
2. Add the required changelog validation command to verification. (evidence: changelog.d/AGENTS.md:8; .plans/20261217-145346-ab-round-1-same-plan.md:266)
3. Update the roadmap’s whole A/B test description to reflect six tickets in round 1. (evidence: docs/roadmap.md:70; .plans/20261217-145346-ab-round-1-same-plan.md:180)

ADD THESE EDGE CASES:
- A planning transcript is modified after the pipeline starts.
- The hidden-test runner exits without valid TAP.
- Token totals are missing or unmeasured, there are no hidden tests, or the behavior denominator is zero.

Do not change anything the validation did not flag.
```