## Plan validation (codex): 20261219-121105-ab-leak-scan-quota-retry.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Leak detection] The proposed fallback clears an ambiguous `..` hit based on whether the destination exists **at scan time**, without knowing the command’s actual working directory. A command run from the stage root can write `../new-file` and remove it before the scan; both proposed checks then pass and the real outside write is cleared. The Codex event parser does not preserve a working directory. — `.plans/20261219-121105-ab-leak-scan-quota-retry.md:105`, `apps/ab-test/engines.mjs:165`, `apps/ab-test/metrics.mjs:462` — This can mark contaminated benchmark results clean. Recover reliable per-call working-directory evidence, or retain an ambiguous hit; add a regression test for an outside write followed by deletion.
- [Quota integration] The plan changes the periodic check in `runSession()` but misses the separate timer in `runB()`. That timer will inherit four retries, contrary to the plan’s one-try rule. Its existing one-second test will finish before the first five-second retry and will not record the required missing-reading note. — `apps/ab-test/side-b.mjs:199`, `apps/ab-test/test/ab-command.test.mjs:202`, `.plans/20261219-121105-ab-leak-scan-quota-retry.md:111` — Update the side B periodic check to pass `tries: 1`, list the affected file and cover both periodic callers.
- [Judgment reuse] The reuse key checks the result commit and requirements list but ignores the newly executed hidden-test control. If that control changes or becomes unjudged, the guard still keeps old `quality2`; the report can count old scores even though the current control is unusable or differs. — `apps/ab-test/judge2.mjs:415`, `apps/ab-test/report2.mjs:201`, `.plans/20261219-121105-ab-leak-scan-quota-retry.md:112` — Specify how control and hidden-test inputs are identified, invalidate or recompute affected results when they change or become unjudged, and test that retry.
- [Test design] The freshness test says the first fetch fails and the clock returns `T` on its first call, but the implementation step reads the clock only **after a body is read**. The successful second fetch therefore receives `T`, making the proposed window fresh rather than stale. — `.plans/20261219-121105-ab-leak-scan-quota-retry.md:110`, `.plans/20261219-121105-ab-leak-scan-quota-retry.md:159`, `apps/ab-test/quota.mjs:18` — Set the fake clock to the actual answer time, or explicitly advance it during the failed attempt, and assert the resulting stale reading.

### Non-blocking concerns

- [Evidence] The cited sandbox observations and ticket counts were not verified in this read-only review. Inspecting the retained stage logs and ticket would establish whether all listed hits and quota stops have the stated causes. — `.plans/20261219-121105-ab-leak-scan-quota-retry.md:16`

### Edge cases the plan should address

- A command writes an outside path and removes it before rescan — current filesystem existence cannot establish where the command ran.
- A hidden-test control that fails or changes between judge retries — cached scores must remain comparable to the current control.
- A side B session ends while a periodic quota request is outstanding — it must keep the intended single-attempt behavior and record a missing-reading note when appropriate.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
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
Update the plan at .plans/20261219-121105-ab-leak-scan-quota-retry.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the filesystem-existence heuristic for clearing ambiguous Codex working-directory hits with reliable per-call working-directory evidence, or retain ambiguous hits. Add a regression test where a command writes outside its stage and removes the file before rescan. The event parser currently drops working-directory information. (evidence: .plans/20261219-121105-ab-leak-scan-quota-retry.md:105; apps/ab-test/engines.mjs:165; apps/ab-test/metrics.mjs:462)
2. Update the separate runB() periodic quota check to pass tries: 1, list side-b.mjs as affected, and test both periodic quota callers. Its existing regression test requires the missing-reading note before the one-second session ends. (evidence: apps/ab-test/side-b.mjs:199; apps/ab-test/test/ab-command.test.mjs:202; .plans/20261219-121105-ab-leak-scan-quota-retry.md:111)
3. Define how a kept judgment accounts for the current hidden-test control and hidden-test inputs. Invalidate or recompute affected results when those inputs or the control change or become unjudged, and add retry tests proving that stale scores do not count. (evidence: apps/ab-test/judge2.mjs:415; apps/ab-test/report2.mjs:201; .plans/20261219-121105-ab-leak-scan-quota-retry.md:112)
4. Correct the freshness test so the injected clock gives the advanced answer time when the successful response is evaluated, or advance it explicitly during the failed attempt. Assert that the reading is stale at that time. (evidence: .plans/20261219-121105-ab-leak-scan-quota-retry.md:110; .plans/20261219-121105-ab-leak-scan-quota-retry.md:159; apps/ab-test/quota.mjs:18)

SHOULD FIX:
1. Mark the retained-sandbox observations and ticket counts as unverified until the stage logs and ticket are inspected. (evidence: .plans/20261219-121105-ab-leak-scan-quota-retry.md:16)

ADD THESE EDGE CASES:
- An outside write is removed before the rescan.
- The hidden-test control changes or becomes unjudged between judge retries.
- A side B session ends while a periodic quota check is outstanding.

Do not change anything the validation did not flag.
```