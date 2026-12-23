## Plan validation (codex): 20261223-023126-plan-start-defects.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Origin checks] The plan permits a start when the origin ref is absent or the fetch fails, using no origin copy or a stale one. The launcher then performs its own fetch, which can succeed and supply a plan containing a later PO question or different text. That can bypass the intended hold. The launcher does not stop merely because the ref was absent before its fetch. Evidence: [plan:41](/Users/gorantubic/Workspace/claude-config/.plans/20261223-023126-plan-start-defects.md:41), [plan:120](/Users/gorantubic/Workspace/claude-config/.plans/20261223-023126-plan-start-defects.md:120), [auto-pipeline.sh:1829](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:1829). Require a successful, readable origin check before automatic or queued starts, or add an equivalent check against the launcher’s fetched copy. Cover a missing ref and a failed dashboard fetch followed by a successful launcher fetch.
- [Merge hold concurrency] The line shares one cache across its start loop, but `mergeCheck()` caches sprint data in that map. If a sprint becomes active after an earlier item cached it as proposed, a later item can receive no merge wait from the old snapshot while `sprintReasons()` sees the now-active sprint and finds no hold. The launcher can then be called before the required merge check. Evidence: [plan:119](/Users/gorantubic/Workspace/claude-config/.plans/20261223-023126-plan-start-defects.md:119), [plan:126](/Users/gorantubic/Workspace/claude-config/.plans/20261223-023126-plan-start-defects.md:126), [sprints/routes.mjs:128](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/routes.mjs:128), [sprint-merge.mjs:471](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/sprint-merge.mjs:471). Revalidate the sprint state used by the merge check before launch, and test a sprint transition during an earlier item’s asynchronous check.

### Non-blocking concerns

- [Test reliability] The new 15-second Git limit has no planned test override. The dashboard rules call for an adjustable limit around real Git work so loaded machines can use a longer limit. Add an option with the production default and use a longer value in real-Git tests. Evidence: [plan:120](/Users/gorantubic/Workspace/claude-config/.plans/20261223-023126-plan-start-defects.md:120), [apps/dashboard/AGENTS.md:26](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:26).

### Edge cases the plan should address

- A tracking ref is missing, or the dashboard fetch fails, while a later successful launcher fetch would reveal a new PO question or changed plan.
- A sprint changes from proposed to active while another queued item is being checked, and its sprint branch still needs the plan merged.
- A real Git fetch takes longer than the production timeout on a loaded test machine.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile, except files explicitly planned as new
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
- [x] Release note step present

This was a read-only review; the planned tests and browser checks were not run.

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-023126-plan-start-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require a successful, readable origin check before an automatic or queued start, or add an equivalent check against the copy fetched by the launcher. Cover both an absent tracking ref and a failed dashboard fetch followed by a successful launcher fetch: the latter can otherwise reveal a newer plan with a PO question or changed text after the dashboard allowed the start. Update the D8 decision and tests accordingly. (evidence: .plans/20261223-023126-plan-start-defects.md:41, .plans/20261223-023126-plan-start-defects.md:120, .claude/scripts/auto-pipeline.sh:1829)
2. Revalidate the sprint state used by the line's merge check before launch. The shared cache can retain a proposed sprint after it becomes active, so mergeCheck can miss the newly applicable merge wait even though the synchronous sprint check sees an active sprint. Add a test that changes the sprint during an earlier queued item's asynchronous check. (evidence: .plans/20261223-023126-plan-start-defects.md:119, .plans/20261223-023126-plan-start-defects.md:126, apps/dashboard/features/sprints/routes.mjs:128, apps/dashboard/features/sprints/sprint-merge.mjs:471)

SHOULD FIX:
1. Make the new Git timeout configurable for tests, retain the production default, and use a longer limit for real-Git tests. (evidence: .plans/20261223-023126-plan-start-defects.md:120, apps/dashboard/AGENTS.md:26)

ADD THESE EDGE CASES:
- An absent tracking ref or failed dashboard fetch followed by a successful launcher fetch of a plan with a new PO question or changed text.
- A sprint changes from proposed to active during another queued item's check while its sprint branch still needs the plan merged.
- A real Git fetch exceeds the production timeout on a loaded test machine.

Do not change anything the validation did not flag.
```