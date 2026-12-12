## Plan validation (codex): 20261212-015328-sprint-contracts-jump.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The sprint fetch reuses the cache key `fetch <root> <branch>` for an explicit refspec, but the watcher already uses that key for a fetch without the refspec before it checks submodules. If a sprint plan caused that earlier fetch, `once()` skips the planned explicit fetch and the submodule check can read a stale or missing remote-tracking ref. — `.plans/20261212-015328-sprint-contracts-jump.md:124`, `apps/dashboard/features/watcher/watcher.mjs:152`, `apps/dashboard/features/watcher/watcher-conditions.mjs:25` — Use a distinct cache key or make every producer of that key perform the same explicit-refspec fetch; test a tick with a sprint plan and a stale tracking ref.
- [Event memory] Step 4 drops every `subNoted` entry whose sprint is absent from `longSprints`, although the sprint loader can omit a file on a transient stat or directory-read failure and returns an empty parse for an unreadable or oversized file. That loses the remembered tip and emits a duplicate event when the file becomes readable again, contrary to D4. — `.plans/20261212-015328-sprint-contracts-jump.md:125`, `apps/dashboard/features/sprints/routes.mjs:62`, `apps/dashboard/features/sprints/routes.mjs:78`, `apps/dashboard/features/sprints/routes.mjs:500` — Preserve memory unless the sprint is conclusively ended or both its file and recovery file are confirmed absent, as `sprintTick()` does; cover transient read and stat failures.
- [Integration] The planned sprint fetch shares the existing `fetch <root> <branch>` cache key with `checkCondition()`, which also fetches without an explicit refspec. A submodule wait condition can therefore produce the same stale-ref failure independently of the go-plan path. — `apps/dashboard/features/watcher/watcher-conditions.mjs:53`, `apps/dashboard/features/watcher/watcher-conditions.mjs:58`, `.plans/20261212-015328-sprint-contracts-jump.md:124` — Include this consumer when fixing and testing the cache-key collision.

### Non-blocking concerns

- [Verification] The prerequisite plans are not yet merged, so `sprint.kind`, `sprintBranchName()` and the final sprint-merge integration cannot be verified against implemented code in this checkout. Recheck their signatures and behavior against the merged prerequisites before implementation. — `.plans/20261212-015328-sprint-contracts-jump.md:34`
- [Tests] The existing event assertion compares the full event shape; adding `sprint: null` to base events requires updating it. The plan lists the test file but does not call out this compatibility assertion. — `apps/dashboard/features/contracts-jump/watcher-contracts-jump.test.mjs:12`, `.plans/20261212-015328-sprint-contracts-jump.md:72`

### Edge cases the plan should address

- A sprint file is temporarily unreadable, oversized, missing from a directory listing, or between its rename and recovery step — its remembered tip must survive.
- A sprint wait condition or go plan fetches the frontend branch earlier in the same tick — the sprint submodule check must still read the freshly fetched ref.
- A base `submodule-behind` event after the new field is added — existing consumers and full-shape assertions must accept `sprint: null`.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261212-015328-sprint-contracts-jump.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Give the sprint branch's explicit-refspec fetch a cache key that cannot be satisfied by a different fetch, or make all producers of that key perform the same explicit-refspec fetch. Include both the go-plan fetch and submodule wait-condition fetch, and test a tick where either runs first with a stale tracking ref. (evidence: .plans/20261212-015328-sprint-contracts-jump.md:124; apps/dashboard/features/watcher/watcher.mjs:152; apps/dashboard/features/watcher/watcher-conditions.mjs:25; apps/dashboard/features/watcher/watcher-conditions.mjs:58)
2. Preserve subNoted when a sprint is temporarily absent from the loader or its kind cannot be read. Remove memory only when the sprint is conclusively ended or its file and recovery file are confirmed absent; add tests for transient directory, stat and read failures and the recovery-file window. (evidence: .plans/20261212-015328-sprint-contracts-jump.md:125; apps/dashboard/features/sprints/routes.mjs:62; apps/dashboard/features/sprints/routes.mjs:78; apps/dashboard/features/sprints/routes.mjs:500)

SHOULD FIX:
1. Require the implementer to recheck the sprint helper signatures and merge integration against the merged prerequisite plans before implementation. (evidence: .plans/20261212-015328-sprint-contracts-jump.md:34)
2. Update the existing full-shape base event assertion for sprint: null. (evidence: apps/dashboard/features/contracts-jump/watcher-contracts-jump.test.mjs:12; .plans/20261212-015328-sprint-contracts-jump.md:72)

ADD THESE EDGE CASES:
- A sprint file is temporarily unreadable, oversized, absent from a directory listing, or between its rename and recovery step.
- A sprint wait condition or go plan fetches the frontend branch earlier in the same tick.
- A base submodule-behind event includes sprint: null and remains compatible with its consumers.

Do not change anything the validation did not flag.
```