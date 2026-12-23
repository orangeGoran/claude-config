## Plan validation (codex): 20261223-023712-failing-tests-on-main.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- None found.

### Non-blocking concerns

- [Discrepancy] The local refs no longer have the relationship recorded in the plan: `origin/main` is `4c0a8170`, and `origin/sprint/night-1223` is `44c252fc`; their diff includes three files. The recorded test runs may still describe the earlier commit, but they do not establish the results on the current tips. Refresh the context and identify the revision used for any new results. — `.plans/20261223-023712-failing-tests-on-main.md:15`
- [Verification] “How to verify” checks the changelog against the sprint base. The changelog rules and the invoked `/changelog-entry` skill also require a passing check against `origin/main`. Include both checks in the verification section so the final checks are explicit. — `.plans/20261223-023712-failing-tests-on-main.md:128`; `changelog.d/AGENTS.md:8`; `.claude/skills/changelog-entry/SKILL.md:66`
- [Test coverage] The proposed title contains HTML tags but no quotation mark, and the harness supplies the same function for `esc` and `escA`. It therefore does not establish that quotes are safe in the `title` attribute. Add an attribute-breaking quote to the fixture and check its escaped form. — `apps/dashboard/test/page-modules-b.test.mjs:8`; `apps/dashboard/test/page-modules-b.test.mjs:135`; `apps/dashboard/features/settings/panel.js:81`
- [Documentation] The status-card fix leaves another stale description: the `statusCard` comment still says the card contains ledger lines. Update it or record it as an open item; an edit to that runtime feature file would also need the dashboard restart rule handled. — `apps/dashboard/features/telegram/poll.mjs:56`; `AGENTS.md:9`
- [Evidence] The reported worker failure, its Node-specific cause, and the historical test counts were not verified in this read-only review. A recorded worker failure and a passing run of the changed test on the affected worker would establish the claimed outcome. — `.plans/20261223-023712-failing-tests-on-main.md:16`; `.plans/20261223-023712-failing-tests-on-main.md:34`

### Edge cases the plan should address

- A title containing a double quote as well as HTML markup — it exercises the attribute boundary as well as the heading text.
- The affected Linux worker does not take the ship test — a local green run does not establish the reported worker-specific fix; retain the planned open item.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected for the planned files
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
Update the plan at .plans/20261223-023712-failing-tests-on-main.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Refresh the context about the sprint and main refs. The local refs now differ, so identify the revision for each test result and do not present the old comparison as current. (evidence: .plans/20261223-023712-failing-tests-on-main.md:15; local git diff origin/sprint/night-1223 origin/main)
2. Add the required changelog check against origin/main to How to verify, alongside the sprint-base check. (evidence: .plans/20261223-023712-failing-tests-on-main.md:128; changelog.d/AGENTS.md:8; .claude/skills/changelog-entry/SKILL.md:66)
3. Add a double quote to the title fixture and check its escaped form in the title attribute. The current harness uses the same escape function for esc and escA. (evidence: apps/dashboard/test/page-modules-b.test.mjs:8; apps/dashboard/test/page-modules-b.test.mjs:135; apps/dashboard/features/settings/panel.js:81)
4. Update or report the stale statusCard comment that still describes ledger lines. If the plan edits the runtime feature file, handle the dashboard restart rule. (evidence: apps/dashboard/features/telegram/poll.mjs:56; AGENTS.md:9)
5. Distinguish the reported Linux failure and its cause from verified results, and retain the requirement to record a passing run on the affected worker or an open item when that worker does not take the test. (evidence: .plans/20261223-023712-failing-tests-on-main.md:34; .plans/20261223-023712-failing-tests-on-main.md:113)

ADD THESE EDGE CASES:
- A title containing a double quote and HTML markup in both the attribute and the heading.
- The affected Linux worker does not take the ship test.

Do not change anything the validation did not flag.
```