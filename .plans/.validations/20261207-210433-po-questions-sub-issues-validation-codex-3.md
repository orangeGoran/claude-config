## Plan validation (codex): 20261207-210433-po-questions-sub-issues.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [References and wiring] The plan targets dashboard files and a server section that have moved. The question helpers are in `apps/dashboard/features/checklist/questions.mjs`, the GitHub reads and cache are in `apps/dashboard/routes/gh-lists.mjs`, and the watcher is in `apps/dashboard/features/watcher/watcher.mjs`. The named test and helper paths have moved too. The proposed imports and edits therefore cannot be applied as written. — [server.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:38), [gh-lists.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:145), [watcher.mjs](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher.mjs:79) — Update the affected files, reference implementation, wiring, steps, tests, and consumer list to match the current modules.
- [Verification] The scoped test commands run `node --test` outside the test line, both in the steps and in How to verify. The repository hook blocks them during a headless run. — [plan:132](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:132), [plan:187](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:187), [AGENTS.md:92](/Users/gorantubic/Workspace/claude-config/AGENTS.md:92), [AGENTS.md:133](/Users/gorantubic/Workspace/claude-config/AGENTS.md:133) — Use the `check-slot.mjs one <file>` row with the current test paths throughout.
- [Recovery] The old-CLI fallback after `unknown flag: --parent` leaves a `sub-issue posting:` line without a matching `sub-issue posted:` line. If the run stops before the fallback comment is recorded, D4 treats the next attempt as an unknown create result and directs the owner to find a sub-issue, even though the create was known not to have sent a request. — [plan:44](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:44), [plan:45](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:45) — Record the definite unsupported-flag outcome durably and define how resume safely completes the comment fallback.
- [Data integrity] The proposed 404 fallback treats a sub-issue list failure as an empty list whenever the in-memory cache has no prior sub-issue rows. That includes the first read after a dashboard restart, even if sub-issues existed before the restart. A transient or permission-related 404 can therefore remove their saved states; a later successful read can emit answers again. — [plan:49](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:49), [gh-lists.mjs:153](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:153), [questions.mjs:231](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/checklist/questions.mjs:231) — Do not treat an unproven 404 as an empty successful read; preserve the baseline unless unsupported sub-issues are established safely.

### Non-blocking concerns

- [Verification] The real GitHub response fields and `gh issue create --parent` behavior were not verified in this read-only review. The plan’s harness also cannot prove them. — [plan:174](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:174) — Keep the specified real-run check as an open item.
- [References] The plan says the checklist still renders question rows, but it also says the Questions box was removed. — [plan:52](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:52), [plan:182](/Users/gorantubic/Workspace/claude-config/.plans/20261207-210433-po-questions-sub-issues.md:182) — Correct the browser-test rationale to describe the current consumer.

### Edge cases the plan should address

- A run stops after the unsupported `--parent` response and before, during, or after the fallback comment post — resume must recover without losing or duplicating the question.
- A dashboard restart precedes a sub-issue-list 404 — saved answer states must not be discarded or produce duplicate events when reads recover.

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
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-210433-po-questions-sub-issues.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Retarget the affected files, reference implementation, wiring, steps, tests and consumer list to the current dashboard modules and test locations. The helpers are in apps/dashboard/features/checklist/questions.mjs, the GitHub reads and cache are in apps/dashboard/routes/gh-lists.mjs, and the watcher is in apps/dashboard/features/watcher/watcher.mjs. (evidence: apps/dashboard/server.mjs:38, apps/dashboard/routes/gh-lists.mjs:145, apps/dashboard/features/watcher/watcher.mjs:79)
2. Replace every scoped node --test command in the steps and How to verify with the check-slot.mjs one <file> row, using the current test paths. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:132, .plans/20261207-210433-po-questions-sub-issues.md:187, AGENTS.md:92, AGENTS.md:133)
3. Record the definite unsupported --parent outcome durably and define safe resume through the comment fallback. The unmatched sub-issue posting line otherwise sends a resumed run to unknown-create recovery. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:44, .plans/20261207-210433-po-questions-sub-issues.md:45)
4. Preserve the saved baseline on an unproven sub-issue-list 404, including the first read after a dashboard restart; do not infer unsupported sub-issues from an empty in-memory cache. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:49, apps/dashboard/routes/gh-lists.mjs:153, apps/dashboard/features/checklist/questions.mjs:231)

SHOULD FIX:
1. Correct the browser-test rationale: the plan says both that the Questions box was removed and that it renders question rows. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:52, .plans/20261207-210433-po-questions-sub-issues.md:182)
2. Keep the real GitHub response and sub-issue creation check as an open item; the fake harness does not prove those behaviors. (evidence: .plans/20261207-210433-po-questions-sub-issues.md:174)

ADD THESE EDGE CASES:
- A run stops after the unsupported --parent response and before, during, or after the fallback comment post; resume must neither lose nor duplicate the question.
- A dashboard restart precedes a sub-issue-list 404; saved answer states must survive and recovery must not emit duplicate events.

Do not change anything the validation did not flag.
```