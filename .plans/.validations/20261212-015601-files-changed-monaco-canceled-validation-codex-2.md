## Plan validation (codex): 20261212-015601-files-changed-monaco-canceled.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Failure path] If step 1 finds a different error shape, the plan skips the guard but continues toward verification. The unconditional `grep` for `watchMonacoCancel` then fails, and the required browser result of zero page errors remains unmet — [.plans/20261212-015601-files-changed-monaco-canceled.md:63](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:63), [.plans/20261212-015601-files-changed-monaco-canceled.md:89](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:89), [.plans/20261212-015601-files-changed-monaco-canceled.md:108](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:108) — Define this as a blocked outcome for the cancellation fix, with a coherent path for any independent work.
- [Error handling] Passing `localStorage` as an argument evaluates the storage getter before `saveClosedGroups()` enters its `try`. If access to the storage object itself throws, the fold handler throws, contrary to the plan’s blocked-storage requirement — [.plans/20261212-015601-files-changed-monaco-canceled.md:66](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:66), [monaco.js:423](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/monaco.js:423) — Put storage acquisition inside a protected operation and test a throwing getter as well as a throwing `setItem`.
- [Browser test] The plan requires a throwaway dashboard whose project roots are checked, but also directs the tester to perform the comparison on the existing dashboard at port 4899. It does not establish that the old dashboard contains the same made-up fixture or passes the ownership check before clicks — [.plans/20261212-015601-files-changed-monaco-canceled.md:101](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:101), [.plans/20261212-015601-files-changed-monaco-canceled.md:102](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:102), [apps/dashboard/AGENTS.md:29](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:29) — Specify isolated old and new dashboards with equivalent fixtures and ownership checks before interactions.

### Non-blocking concerns

- [Evidence] The actual cancellation event, its stack, and whether preventing its default changes the browser harness’s page-error count cannot be verified by reading. Step 1 and the browser test must establish these facts — [monaco.js:293](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/monaco.js:293), [.plans/20261212-015601-files-changed-monaco-canceled.md:89](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015601-files-changed-monaco-canceled.md:89).
- [Sibling search] The plan fixes two undeclared names but does not require the project’s post-fix search for the same defects in sibling code — [AGENTS.md](/Users/gorantubic/Workspace/claude-config/AGENTS.md) — Add that search and fix or report any matches.

### Edge cases the plan should address

- Accessing `localStorage` itself throws before a store is passed to the helper.
- The observed cancellation does not match the proposed guard, or the browser harness still counts a prevented event.
- The old dashboard cannot be given the same isolated fixture as the new dashboard.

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
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-015601-files-changed-monaco-canceled.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define the outcome when step 1 finds a different cancellation shape as blocked for the cancellation fix, and make the independent work and verification path coherent; do not require a missing guard or claim the zero-error goal was met. (evidence: .plans/20261212-015601-files-changed-monaco-canceled.md:63, :89, :108)
2. Protect acquisition of localStorage as well as setItem, and add a test for a storage getter that throws. Passing localStorage as an argument evaluates it before the helper's try. (evidence: .plans/20261212-015601-files-changed-monaco-canceled.md:66; apps/dashboard/features/pr/monaco.js:423)
3. Specify isolated old and new dashboards with equivalent made-up fixtures, and check each dashboard's project roots before interactions. The existing port 4899 dashboard is not established as that fixture. (evidence: .plans/20261212-015601-files-changed-monaco-canceled.md:101-102; apps/dashboard/AGENTS.md:29)

SHOULD FIX:
1. Require a search of sibling code for the same undeclared-name defects, with fixes or a report of matches. (evidence: AGENTS.md, Code rules)
2. Record the observed cancellation shape and whether preventDefault changes the browser harness's page-error count; these facts require the planned live test. (evidence: apps/dashboard/features/pr/monaco.js:293; .plans/20261212-015601-files-changed-monaco-canceled.md:89)

ADD THESE EDGE CASES:
- Accessing localStorage itself throws before a store is passed to the helper.
- The observed cancellation does not match the proposed guard, or the browser harness still counts a prevented event.
- The old dashboard cannot be given the same isolated fixture as the new dashboard.

Do not change anything the validation did not flag.
```