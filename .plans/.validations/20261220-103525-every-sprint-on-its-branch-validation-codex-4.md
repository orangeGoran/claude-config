## Plan validation (codex): 20261220-103525-every-sprint-on-its-branch.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Project rules and wiring] The new status module is instructed to import `writeIfUnchanged` from the conductor feature, while `routes.mjs` retains its existing import. The feature-import allowlist covers only `features/sprints/routes.mjs`; the new cross-feature import fails the full-suite guard and violates the rule that the allowlist only gets shorter — [plan:126](/Users/gorantubic/Workspace/claude-config/.plans/20261220-103525-every-sprint-on-its-branch.md:126), [features.test.mjs:172](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/features.test.mjs:172), [features.test.mjs:232](/Users/gorantubic/Workspace/claude-config/apps/dashboard/test/features.test.mjs:232). Pass the existing helper into the new module or use another integration that does not add a cross-feature import, and verify with the feature guard.
- [Branch safety] The ancestry check treats a branch as fresh whenever its tip is an ancestor of the base. A branch from an earlier sprint whose commits were merged into the base also meets that condition, so Confirm can reuse an old sprint branch despite the plan’s promise to refuse branches with their own commits — [plan:124](/Users/gorantubic/Workspace/claude-config/.plans/20261220-103525-every-sprint-on-its-branch.md:124), [sprint-branch.mjs:103](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/sprint-branch.mjs:103). Distinguish branches created by the current confirmation attempt from pre-existing sprint branches, preserve safe retries, and test a previously merged branch.
- [Retry and persisted state] The plan assumes an accepted behind-base branch has no merge entry, so the first watcher tick will merge the base. Merge state is persisted by sprint name and project, and the daily tick skips an entry already marked for today — [plan:124](/Users/gorantubic/Workspace/claude-config/.plans/20261220-103525-every-sprint-on-its-branch.md:124), [sprint-merge.mjs:96](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/sprint-merge.mjs:96), [sprint-merge.mjs:429](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/sprint-merge.mjs:429). Define how a new sprint or confirmation invalidates stale merge state, or otherwise guarantees the required merge, and test reuse on the same day.
- [Legacy events] The new conductor instruction says every confirmation event means branches were made, but old short-sprint confirmation events have neither `kind` nor `branch` and can remain queued. This can tell the conductor to treat a legacy base sprint as branched, contrary to the compatibility decision — [plan:131](/Users/gorantubic/Workspace/claude-config/.plans/20261220-103525-every-sprint-on-its-branch.md:131), [conductor.mjs:198](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/conductor/conductor.mjs:198). Specify and test distinct handling for old base, old long, and new branch confirmation events.
- [Ownership and concurrency] Confirm checks conductor ownership before asynchronous git work, then writes the active status even if watcher ownership changes during that work. The event is emitted only when the original dashboard still holds the lock, so the sprint can become active without notifying the new owner’s conductor — [plan:127](/Users/gorantubic/Workspace/claude-config/.plans/20261220-103525-every-sprint-on-its-branch.md:127), [sprint-branch.mjs:70](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/sprint-branch.mjs:70), [watcher-notify.mjs:31](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher-notify.mjs:31). Define a fenced ownership check immediately before activation and a reliable event handoff, including the supported watcher-off case; test ownership loss during git work.
- [Dialog integration] The proposed dialog uses shared `post()` and expects `output` failures to appear only in the dialog or do nothing after it closes. Shared `post()` already calls `alert()` for every `output`, before returning; the fake-post test cannot detect that side effect — [plan:135](/Users/gorantubic/Workspace/claude-config/.plans/20261220-103525-every-sprint-on-its-branch.md:135), [main.js:300](/Users/gorantubic/Workspace/claude-config/apps/dashboard/page/js/main.js:300). Provide a way for this call to suppress the shared alert and test the real integration, including a late non-JSON response.

### Non-blocking concerns

- [Verification] The plan’s count and status of existing private sprint files were not verified in this read-only review. Rechecking those files immediately before rollout would establish the current migration population.
- [Browser test] The comparison names the real dashboard on port 4899 — [plan:194](/Users/gorantubic/Workspace/claude-config/.plans/20261220-103525-every-sprint-on-its-branch.md:194). Specify a read-only comparison there and perform Confirm only against the isolated test dashboard.

### Edge cases the plan should address

- A prior sprint branch whose commits have already been merged into the base.
- A reused sprint name with a same-day saved merge result.
- Watcher ownership changes while branch creation is in progress.
- A queued legacy base-sprint confirmation delivered after restart.
- A non-JSON response arrives after the shared dialog has closed.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-103525-every-sprint-on-its-branch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Avoid a new cross-feature import from sprint-status.mjs to the conductor feature. Pass the existing writeIfUnchanged helper into the new module or use another integration that obeys the feature boundary. Add the feature-import guard to verification. (evidence: plan line 126; apps/dashboard/test/features.test.mjs:172 and :232; apps/dashboard/AGENTS.md:14)
2. Replace the ancestry-only freshness decision with a way to distinguish branches created by the current confirmation attempt from pre-existing sprint branches, while preserving safe retries. Test a prior sprint branch whose commits were merged into base. (evidence: plan line 124; apps/dashboard/features/sprints/sprint-branch.mjs:103)
3. Define how confirmation or a new sprint invalidates stale same-name merge state, or otherwise guarantees that a behind-base branch receives the required merge. Add a same-day reuse test. (evidence: plan line 124; apps/dashboard/features/sprints/sprint-merge.mjs:96 and :429)
4. Give queued old base-sprint, old long-sprint, and new branch-sprint confirmation events distinct conductor instructions. Test all three, including delivery after restart. (evidence: plan line 131; apps/dashboard/features/conductor/conductor.mjs:198)
5. Fence ownership immediately before activation and specify a reliable event handoff if watcher ownership changes during branch creation, including the supported watcher-off case. Test ownership loss during git work. (evidence: plan line 127; apps/dashboard/features/sprints/sprint-branch.mjs:70; apps/dashboard/features/watcher/watcher-notify.mjs:31)
6. Suppress the shared post() alert for this dialog call, and test the real response integration, including a late non-JSON response after the dialog closes. (evidence: plan line 135; apps/dashboard/page/js/main.js:300)

SHOULD FIX:
1. Recheck the existing sprint-file population immediately before rollout; the plan’s counts were not verified during this read-only review. (evidence: plan line 25)
2. State that the comparison with the dashboard on port 4899 is read-only and that Confirm is exercised only on the isolated test dashboard. (evidence: plan lines 193–194)

ADD THESE EDGE CASES:
- A prior sprint branch whose commits have already been merged into base.
- A reused sprint name with a same-day saved merge result.
- Watcher ownership changes while branch creation is in progress.
- A queued legacy base-sprint confirmation delivered after restart.
- A non-JSON response arrives after the shared dialog has closed.

Do not change anything the validation did not flag.
```