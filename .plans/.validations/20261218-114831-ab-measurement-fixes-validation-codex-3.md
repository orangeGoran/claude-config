## Plan validation (codex): 20261218-114831-ab-measurement-fixes.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Minutes] Codex rollout spans are added without adding their endpoints to the activity points. With Claude events at minutes 0 and 60 and a rollout at minutes 10–50, the specified algorithm caps the whole 60-minute gap at 10 minutes because no span covers it; the 40-minute rollout is undercounted. The planning-session step also omits its rollout spans. — `.plans/20261218-114831-ab-measurement-fixes.md:36`, `.plans/20261218-114831-ab-measurement-fixes.md:110`, `.plans/20261218-114831-ab-measurement-fixes.md:116`, `.plans/20261218-114831-ab-measurement-fixes.md:117` — Add rollout endpoints as points and include rollout spans in both run and planning activity; test a rollout strictly inside a larger Claude gap.
- [Minutes] The plan assumes existing B logs have timestamps, but the harness writes Claude’s stdout directly to `log.jsonl`, and the repository’s representative B fixture has no timestamps. The proposed parser returns null with fewer than two points, so the promised remeasurement is not established for those logs. — `apps/ab-test/side-b.mjs:172`, `apps/ab-test/side-b.mjs:186`, `apps/ab-test/test/ab-helpers.mjs:170`, `.plans/20261218-114831-ab-measurement-fixes.md:110` — Verify the existing log format with a sanitized representative fixture and specify a viable timestamp source and explicit missing-data behavior for existing and future B runs. The real round 1 logs were not verified in this read-only repository review.
- [Leak scan] The proposed rule skips the first positional argument of `rg`, `grep` or `egrep` as search text even when an option already supplied the pattern. For example, `rg -e needle ../../../ticket.json` makes the escaping path the first positional argument and can suppress the leak. — `.plans/20261218-114831-ab-measurement-fixes.md:41`, `apps/ab-test/metrics.mjs:133` — Specify option-aware handling, including `-e` and `-f`, and conservatively flag ambiguous commands; add escaping-path tests.
- [Concurrency] The rescan step reads metrics before it takes the sandbox lock, then writes the old object under the lock. A judge or another writer can update quality between the read and lock acquisition, and rescan can overwrite that update. — `.plans/20261218-114831-ab-measurement-fixes.md:114`, `apps/ab-test/judge.mjs:472`, `apps/ab-test/judge.mjs:536` — Acquire the lock before reading ticket, log and metrics, and hold it through the atomic write; test that a concurrent update is retained or rescan is refused.
- [Project rules] The new `rescan` command is explicitly planned without an allow rule, but the repository requires new commands to be added to both the Commands table and `.claude/settings.json` in the same change. The plan also says the owner excluded `.claude/` changes. — `AGENTS.md:145`, `.plans/20261218-114831-ab-measurement-fixes.md:34`, `.plans/20261218-114831-ab-measurement-fixes.md:44` — Resolve this conflict with the owner and specify the authorized compliant change before implementation.
- [Verification] The post-merge A/B commands are inside “How to verify” but have no headless allow rule. The plan calls them read-only, although `side-a` writes metrics, `rescan` rewrites metrics, and `report` writes HTML. — `.plans/20261218-114831-ab-measurement-fixes.md:168`, `.claude/settings.json:4`, `apps/ab-test/side-a.mjs:387`, `apps/ab-test/report.mjs:343` — Separate the owner’s post-merge actions from headless verification, describe their writes, and ensure every command retained in “How to verify” has an applicable allow rule.

### Non-blocking concerns

- [Reporting] The plan says readers can inspect each planning window in the report, but the report steps only store `split.plan.sessions`; they do not add a display for it. — `.plans/20261218-114831-ab-measurement-fixes.md:38`, `.plans/20261218-114831-ab-measurement-fixes.md:121` — Add the session windows to the report or correct the stated outcome.
- [Reporting] The prescribed previous-leak text always says `was: leak suspected`, even when the previous result was clean and the new result is suspected. The current report has no leak row to extend. — `.plans/20261218-114831-ab-measurement-fixes.md:119`, `apps/ab-test/report.mjs:193` — Specify a leak row and render the actual previous state in both directions.

### Edge cases the plan should address

- A writer transcript has no eligible typed user line before its first write — define the window fallback and note.
- A rescan has fewer than two usable timestamps — display the measurement as unavailable rather than implying it was measured.
- A planning or run rollout overlaps a window boundary — define clipping and avoid counting the same activity twice.
- A rescan changes a prior clean leak result to suspected — preserve and display the correct prior state.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261218-114831-ab-measurement-fixes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add Codex rollout endpoints as activity points and include rollout spans in both run and planning windows. Test a rollout strictly inside a larger Claude event gap. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:36, .plans/20261218-114831-ab-measurement-fixes.md:110, .plans/20261218-114831-ab-measurement-fixes.md:116, .plans/20261218-114831-ab-measurement-fixes.md:117)
2. Verify the timestamp format of existing B logs with a sanitized representative fixture. Specify a viable timestamp source and explicit missing-data behavior for existing and future B runs; the harness writes stdout directly and its representative fixture has no timestamps. (evidence: apps/ab-test/side-b.mjs:172, apps/ab-test/side-b.mjs:186, apps/ab-test/test/ab-helpers.mjs:170)
3. Make the leak scan recognize grep, rg and egrep options that provide the pattern, including -e and -f, and conservatively handle ambiguous commands. Test an escaping path such as `rg -e needle ../../../ticket.json`. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:41, apps/ab-test/metrics.mjs:133)
4. Take the sandbox lock before reading ticket, log and metrics for rescan, and hold it through the atomic write. Test concurrent updates or lock refusal. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:114, apps/ab-test/judge.mjs:472, apps/ab-test/judge.mjs:536)
5. Resolve with the owner the conflict between the required allow rule for the new rescan command and the decision to leave .claude/ unchanged; specify the authorized compliant change. (evidence: AGENTS.md:145, .plans/20261218-114831-ab-measurement-fixes.md:34, .plans/20261218-114831-ab-measurement-fixes.md:44)
6. Separate the owner's post-merge actions from headless verification, state that they write metrics and report files, and give every command retained in How to verify an applicable headless allow rule. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:168, .claude/settings.json:4, apps/ab-test/side-a.mjs:387, apps/ab-test/report.mjs:343)

SHOULD FIX:
1. Display the planning-session windows in the report, or correct the claim that readers can inspect them there. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:38, .plans/20261218-114831-ab-measurement-fixes.md:121)
2. Specify a report leak row and show the actual previous leak state in both directions. (evidence: .plans/20261218-114831-ab-measurement-fixes.md:119, apps/ab-test/report.mjs:193)

ADD THESE EDGE CASES:
- A writer transcript has no eligible typed user line before its first write.
- A rescan has fewer than two usable timestamps.
- A planning or run rollout overlaps a window boundary.
- A rescan changes a prior clean leak result to suspected.

Do not change anything the validation did not flag.
```