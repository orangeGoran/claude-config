## Plan validation (codex): 20261129-085804-keep-auto-prs-updated.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Concurrency] The lock protects the update from actions that start **after** the lock is written, but the busy checks cannot see a run launch, chat, Push, or Discard already in progress in a second dashboard. `localLocks`, `launches`, and `chats` are process-local; the plan reads those local values after taking the new lock. An update can therefore push or fast-forward while another dashboard is already working in the same plan. — [.plans/20261129-085804-keep-auto-prs-updated.md:166](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:166), [server.mjs:2407](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2407), [server.mjs:2474](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2474) — Define shared, atomic coordination for both the update and the operations it must exclude, including operations already underway before the update starts. Test both orderings across two dashboards.
- [Security] `prsToUpdate()` treats two missing repository names as equal, although the plan says a deleted fork must be excluded. A row with both values absent can pass the same-repository guard and cause a push to an `origin` branch with the same name. The test fixture explicitly relies on this behavior, so it cannot prove the guard. — [.plans/20261129-085804-keep-auto-prs-updated.md:159](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:159), [.plans/20261129-085804-keep-auto-prs-updated.md:222](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:222) — Require both repository names to be present before comparing them, and give the fake PR rows explicit repository names.

### Non-blocking concerns

- [Timing] Three updates per project do not bound a tick to a short interval: each update contains multiple sequential Git calls, each with a five-minute timeout. Other projects can wait substantially longer than one minute. — [.plans/20261129-085804-keep-auto-prs-updated.md:50](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:50) — State the practical delay or add an overall time budget.
- [Verification] The plans named in the `Waits for` header have not been validated here as merged future implementations. Their final symbols and integration must be checked when this plan runs. — [.plans/20261129-085804-keep-auto-prs-updated.md:5](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085804-keep-auto-prs-updated.md:5)

### Edge cases the plan should address

- An operation in a second dashboard starts immediately before the updater acquires its lock — it must finish or prevent the update before the updater checks and changes the branch.
- Either or both repository names are missing in a GitHub PR response — the PR must be excluded.
- A PR head is force-moved to an ancestor between the final remote check and push — a normal push can still succeed; use an explicit expected-head guard if the unchanged-head guarantee is required.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085804-keep-auto-prs-updated.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define shared, atomic coordination between PR updates and launches, chats, Push, Discard, and cleanup across dashboards, including operations already in progress before the updater takes its lock. Add tests for both operation orderings across two dashboards. The planned busy checks read process-local state and cannot detect another dashboard's existing work. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:166; apps/dashboard/server.mjs:2407; apps/dashboard/server.mjs:2474)
2. Require both head and base repository names to be present before comparing them in prsToUpdate; give fake PR rows explicit repository names and test missing names. Two missing names currently compare equal and can pass the same-repository guard. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:159; .plans/20261129-085804-keep-auto-prs-updated.md:222)

SHOULD FIX:
1. State the practical watcher delay or add an overall time budget: three updates can each make multiple sequential Git calls with five-minute timeouts. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:50)
2. Recheck the final merged implementations of both Waits for plans when this plan runs; their future integration could not be verified in this review. (evidence: .plans/20261129-085804-keep-auto-prs-updated.md:5)

ADD THESE EDGE CASES:
- An operation in another dashboard starts immediately before the updater takes its lock.
- Either or both repository names are missing in a GitHub PR response.
- A PR head is force-moved to an ancestor between the final remote check and the push; use an explicit expected-head guard if the unchanged-head guarantee is required.

Do not change anything the validation did not flag.
```