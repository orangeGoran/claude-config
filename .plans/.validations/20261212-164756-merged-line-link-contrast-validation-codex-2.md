## Plan validation (codex): 20261212-164756-merged-line-link-contrast.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Project rules] The browser test permits existing profile data and does not require checking the test dashboard’s project roots before scripted clicks — `.plans/20261212-164756-merged-line-link-contrast.md:100`; `apps/dashboard/AGENTS.md:31` — the test could interact with a dashboard or project outside its own test folder. Require an isolated test project and a check of every `/api/state` project root before scripted clicks or posts.

### Non-blocking concerns

- [Scope] The goal says every link on a tinted light background will pass 4.5:1, but the specified checks cover only the merged-line mixes and `--sel` — `.plans/20261212-164756-merged-line-link-contrast.md:9`; `.plans/20261212-164756-merged-line-link-contrast.md:76` — narrow the claim to the backgrounds checked, or identify and verify all backgrounds covered by it.
- [Verification] The claims about open PR overlap and the prior axe measurement were not verified in this read-only review — `.plans/20261212-164756-merged-line-link-contrast.md:14`; `.plans/20261212-164756-merged-line-link-contrast.md:20` — current PR inspection and the planned browser comparison would establish them.

### Edge cases the plan should address

- A stale server already occupies the chosen port — confirm the server and its project roots belong to the test before interacting with it.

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
Update the plan at .plans/20261212-164756-merged-line-link-contrast.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require an isolated test project and, before scripted clicks or posts, check that every project root in the test dashboard's /api/state belongs to the test's own folder. Remove the option to use existing profile data without that guarantee. (evidence: .plans/20261212-164756-merged-line-link-contrast.md:100; apps/dashboard/AGENTS.md:31)

SHOULD FIX:
1. Narrow the claim that every link on a tinted light background passes 4.5:1 to the backgrounds actually checked, or identify and verify all backgrounds covered by that claim. (evidence: .plans/20261212-164756-merged-line-link-contrast.md:9,76)

ADD THESE EDGE CASES:
- A stale server occupies the chosen port: confirm the server and its project roots belong to the test before interacting with it. (evidence: apps/dashboard/AGENTS.md:31)

Do not change anything the validation did not flag.
```