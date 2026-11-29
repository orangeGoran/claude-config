## Plan validation (codex): 20261129-085804-keep-auto-prs-updated.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The PR picker identifies a head only by branch name, then fetches and pushes that name on `origin`. A fork PR can have the same `auto/*` branch name as a different branch in the base repository, so the updater can modify the wrong branch. The final PR check also omits head repository and head SHA. — `.plans/20261129-085804-keep-auto-prs-updated.md:152`, `.plans/20261129-085804-keep-auto-prs-updated.md:162`, `.plans/20261129-085804-keep-auto-prs-updated.md:172` — Include head-repository identity and SHA in discovery and the final check; skip heads that are not in the target repository, and test a fork with a colliding branch name.
- [Data safety] The updater treats any `auto/` head as a plan slug and uses the suffix in a temporary path that it may recursively remove. It does not apply the dashboard’s plan-name validation or prove that the resolved path stays inside the update directory. — `.plans/20261129-085804-keep-auto-prs-updated.md:160`, `.plans/20261129-085804-keep-auto-prs-updated.md:164`, `apps/dashboard/server.mjs:3468` — Validate the slug and the resolved temporary path before any worktree or removal operation; test nested and invalid branch names.
- [Concurrency] `localLocks` is an in-memory set, while another dashboard with the same HOME can still handle chat and launch requests even though only one owns the watcher. Those requests do not see the updater’s lock, so a run or chat can start during the update. — `.plans/20261129-085804-keep-auto-prs-updated.md:53`, `apps/dashboard/server.mjs:2383`, `apps/dashboard/server.mjs:2291` — Use a shared per-plan lock honored by every dashboard instance, or otherwise prevent concurrent actions across instances; test with two servers.
- [Version correctness] The plan updates the lock file only when the merged `package.json` version differs from the target. A clean merge can already contain the target package version while the lock file still contains a different version, leaving an inconsistent commit. — `.plans/20261129-085804-keep-auto-prs-updated.md:170` — Check and reconcile each applicable version field independently, including after a clean merge; add a test where the package version is already correct and the lock version is stale.
- [Pagination] `listOpenPrs()` treats at most ten successfully read pages as a complete list, then drops queued branches absent from those rows. A repository with more than 1,000 matching PRs can therefore lose pending updates without an event. — `.plans/20261129-085804-keep-auto-prs-updated.md:158`, `.plans/20261129-085804-keep-auto-prs-updated.md:179` — Detect an incomplete result at the limit and retain the queue, or paginate to completion; test the limit.
- [Recovery] The plan saves the queue deletion before adding the event, while events and notifications are written later. A crash in between loses the promised stop event and notification permanently. — `.plans/20261129-085804-keep-auto-prs-updated.md:180`, `apps/dashboard/server.mjs:2272` — Define durable, idempotent delivery for stopped results and test a restart between saving the result and delivering the event and notification.

### Non-blocking concerns

- [Discrepancy] The plan says a head that moves during the update makes a non-force push fail. That is not guaranteed if the new remote head is an ancestor of the proposed commit. — `.plans/20261129-085804-keep-auto-prs-updated.md:52` — State the precise guarantee and check the expected head immediately before pushing.
- [Verification limit] The review is read-only; it did not execute the proposed tests or verify behavior against GitHub. The plan’s end-to-end tests should establish those behaviors in its implementation run.

### Edge cases the plan should address

- A fork PR and an origin branch share the same `auto/*` name — prevents an update to the wrong branch.
- A second dashboard starts a chat or run while the watcher is updating the same plan — protects concurrent work.
- A package version is already the target while a lock-file version is stale — keeps the files consistent.
- The open-PR list exceeds the pagination limit — preserves queued work.
- The watcher crashes after recording a stop but before notifying — preserves the owner’s recovery signal.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085804-keep-auto-prs-updated.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Include head-repository identity and SHA in PR discovery and the final check. Skip fork heads when pushing to origin, and test a fork whose branch name collides with an origin branch. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:152, :162, :172)
2. Validate the plan slug and prove the resolved temporary path stays inside the update directory before worktree operations or recursive removal. Test nested and invalid branch names. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:160, :164; apps/dashboard/server.mjs:3468)
3. Make the per-plan lock effective across dashboard instances for updates, chats, launches and cleanup, and test two servers sharing one HOME. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:53; apps/dashboard/server.mjs:2383, :2291)
4. Check and reconcile the package and each applicable lock-file version independently, including when the package already has the target version. Add a stale-lock test. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:170)
5. Detect an incomplete open-PR list at the pagination limit and retain the queue, or paginate to completion. Test more than 1,000 matching PRs. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:158, :179)
6. Specify durable, idempotent delivery of stopped results, events and notifications, and test a crash between saving the result and delivering it. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:180; apps/dashboard/server.mjs:2272)

SHOULD FIX:
1. Correct the claim that every concurrent head movement makes a non-force push fail, and check the expected head immediately before pushing. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:52)

ADD THESE EDGE CASES:
- A fork PR and an origin branch share an auto/* name.
- A second dashboard starts work while the watcher updates the same plan.
- The package version is already correct but the lock-file version is stale.
- The open-PR list exceeds the pagination limit.
- A crash occurs after a stop is saved but before notification.

Do not change anything the validation did not flag.
```