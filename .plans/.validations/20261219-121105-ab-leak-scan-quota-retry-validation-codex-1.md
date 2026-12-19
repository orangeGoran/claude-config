## Plan validation (codex): 20261219-121105-ab-leak-scan-quota-retry.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Leak detection] The proposed two-start rule clears a call when either possible start resolves its path inside the stage. Claude review and recheck sessions actually start in the stage folder, so `cat ../some-file` from that folder is a real outside-stage read that the `code/` interpretation would clear. A rescan can then mark the stage clean and allow its variant to count. — `apps/ab-test/variants.mjs:322`, `apps/ab-test/metrics.mjs:343`, `apps/ab-test/report2.mjs:212` — Preserve known working directories and treat unresolved ambiguity conservatively, with tests for both a real escape from the stage root and an allowed read from `code/`.

- [Quota freshness] The retry design leaves `now = Date.now()` captured once at the start of `quotaCheck()`. A reading just under two hours old at that instant can be accepted after the retries have made it stale, allowing a run to start without the fresh reading required by the parent plan. — `apps/ab-test/quota.mjs:17`, `apps/ab-test/quota.mjs:29`, `.plans/20261216-113912-pipeline-ab-test-parent.md:21` — Evaluate freshness at the time of the successful response, retaining a deterministic clock for tests, and test a reading that crosses the freshness boundary during retry.

### Non-blocking concerns

- [Timing] The documented 35 seconds covers the waits, not request time. Each of four attempts can also take up to 10 seconds, for up to about 75 seconds before overhead. — `apps/ab-test/quota.mjs:14`, `apps/ab-test/quota.mjs:33` — State the total bound and test timeout failures.
- [Retry lifecycle] A periodic quota check can still be waiting when its session ends. The planned timer promises can keep the process alive and continue making requests after the session has completed. — `apps/ab-test/session.mjs:51`, `apps/ab-test/session.mjs:67` — Cancel or otherwise prevent pending retry work from extending the completed session.
- [Runbook] The runbook says the seven stages of `#401` will appear while iterating over six experiment ticket numbers; `#401` is the plan’s ticket, not one of those sandbox numbers. — `.plans/20261219-121105-ab-leak-scan-quota-retry.md:5`, `.plans/20261219-121105-ab-leak-scan-quota-retry.md:184` — Identify the actual sandbox tickets and expected stage lines.
- [Evidence] The claims about the existing sandbox logs and Codex rollout working directories were not verified in this read-only repository review. — `.plans/20261219-121105-ab-leak-scan-quota-retry.md:16` — Verify them against the retained logs under an authorized review.

### Edge cases the plan should address

- A review command known to start at the stage root reads `../some-file`; the alternative `code/` interpretation must not erase the hit.
- A successful retry returns a reading that became older than two hours while the check was waiting.
- A session ends while a periodic quota check is waiting to retry.
- All requests time out, rather than failing immediately.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261219-121105-ab-leak-scan-quota-retry.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the two-start rule that clears a hit whenever either working directory is safe. Preserve known working directories and handle unresolved ambiguity conservatively so a real outside-stage read cannot become a clean stage or counted variant. Add tests for an actual escape from the stage root and an allowed read from code/. (evidence: apps/ab-test/variants.mjs:322, apps/ab-test/metrics.mjs:343, apps/ab-test/report2.mjs:212)
2. Evaluate quota-reading freshness at the successful response time, rather than using a timestamp captured before the retry waits. Keep a deterministic clock for tests and test a reading that crosses the two-hour boundary during retry. (evidence: apps/ab-test/quota.mjs:17, apps/ab-test/quota.mjs:29, .plans/20261216-113912-pipeline-ab-test-parent.md:21)

SHOULD FIX:
1. Correct the retry timing documentation: 35 seconds is the sum of waits; four requests can each take up to 10 seconds as well. Add a timeout-failure test. (evidence: apps/ab-test/quota.mjs:14, apps/ab-test/quota.mjs:33)
2. Specify how pending periodic quota retries stop when the session ends, so they do not extend the process or continue requesting readings. (evidence: apps/ab-test/session.mjs:51, apps/ab-test/session.mjs:67)
3. Correct the runbook’s reference to the seven stages of #401 by identifying the sandbox tickets and expected stage lines. (evidence: .plans/20261219-121105-ab-leak-scan-quota-retry.md:5, .plans/20261219-121105-ab-leak-scan-quota-retry.md:184)
4. Verify the claims about retained sandbox logs and Codex rollout working directories before relying on them. (evidence: .plans/20261219-121105-ab-leak-scan-quota-retry.md:16)

ADD THESE EDGE CASES:
- A review command known to start at the stage root reads ../some-file.
- A reading becomes older than two hours during the retry waits.
- A session ends while a periodic quota check is waiting to retry.
- All quota requests time out.

Do not change anything the validation did not flag.
```