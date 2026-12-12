## Plan validation (codex): 20261212-015328-sprint-contracts-jump.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data shape] Step 2 filters `loadSprints()` entries by `status`, `kind` and errors without naming their nested location. The existing entries hold those values under `s.sprint` — [routes.mjs:87](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/routes.mjs:87), [routes.mjs:102](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/routes.mjs:102). Following the step literally returns no active long sprints, so no sprint checks or cards appear. Specify `s.sprint.status`, `s.sprint.kind` and `s.sprint.errors`, and retain `s.name` for the mapping.
- [Error handling] Step 3 requires the specific D5 error when the contracts sprint branch is missing, but the existing explicit fetch returns immediately on failure before the subsequent ref check — [watcher-conditions.mjs:125](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher-conditions.mjs:125). A missing remote branch therefore produces the generic fetch error, and a stale local ref cannot establish that the remote branch still exists. Specify how to distinguish a missing remote branch from another fetch failure without trusting a stale ref, and test both cases.
- [Duplicate events] The plan drops a sprint’s saved `notedTip` whenever it is absent from `longSprints`, including when it is paused or temporarily unreadable — [.plans/20261212-015328-sprint-contracts-jump.md:44](/Users/gorantubic/Workspace/claude-config/.plans/20261212-015328-sprint-contracts-jump.md:44), [routes.mjs:65](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/routes.mjs:65). On resume or recovery, the same unchanged tip emits another behind event. The existing sprint watcher preserves state across transient file visibility failures for this reason — [routes.mjs:500](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/routes.mjs:500). Preserve event-deduplication state separately while hiding inactive cards, and distinguish confirmed removal or End from an unreadable sprint.

### Non-blocking concerns

- [Verification] The changelog rules require `node .claude/scripts/changelog-validate.mjs --base origin/main` to print `PASS`, but the plan omits it from verification — [changelog.d/AGENTS.md:8](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:8). Add the command.
- [Dependency] `sprintBranchName()` and the sprint `kind` are planned by an unmerged dependency, so their final implementation and wiring cannot yet be verified — [.plans/20261212-011209-long-sprint-branches.md:121](/Users/gorantubic/Workspace/claude-config/.plans/20261212-011209-long-sprint-branches.md:121). Recheck them against the merged dependency before implementation.

### Edge cases the plan should address

- A paused sprint resumes with the same upstream tip — it should not repeat the prior notification.
- A sprint file or its directory is temporarily unreadable — recovery should not repeat events or silently discard deduplication state.
- A remote sprint branch was deleted after a previous successful fetch — a stale tracking ref must not make it appear present.
- The frontend sprint branch is missing, or a fetch fails for a network reason — each should produce the appropriate error without changing the base record.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-015328-sprint-contracts-jump.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify that longActive filters loadSprints entries by s.sprint.status, s.sprint.kind and s.sprint.errors, and maps s.name to the result. Add a test that proves an active long sprint is returned. (evidence: apps/dashboard/features/sprints/routes.mjs:87 and apps/dashboard/features/sprints/routes.mjs:102)
2. Specify how the watcher distinguishes a missing remote contracts sprint branch from another fetch failure without trusting a stale remote-tracking ref. Test a missing branch, a deleted branch with a stale ref, and another fetch failure. (evidence: apps/dashboard/features/watcher/watcher-conditions.mjs:125)
3. Preserve the sprint record’s event-deduplication state while inactive cards are hidden, and distinguish a confirmed ended or removed sprint from a temporarily unreadable sprint. Test pause and resume, and transient read failure and recovery, with the same upstream tip. (evidence: .plans/20261212-015328-sprint-contracts-jump.md:44 and apps/dashboard/features/sprints/routes.mjs:500)

SHOULD FIX:
1. Add node .claude/scripts/changelog-validate.mjs --base origin/main to verification and require PASS. (evidence: changelog.d/AGENTS.md:8)
2. Recheck sprintBranchName(), sprint kind and their wiring against the merged dependency before implementation. (evidence: .plans/20261212-011209-long-sprint-branches.md:121)

ADD THESE EDGE CASES:
- A paused sprint resumes with the same upstream tip.
- A sprint file or directory is temporarily unreadable and then recovers.
- The remote sprint branch is deleted while a stale tracking ref remains.
- The frontend sprint branch is missing, or a fetch fails for a network reason, while the base record remains unchanged.

Do not change anything the validation did not flag.
```