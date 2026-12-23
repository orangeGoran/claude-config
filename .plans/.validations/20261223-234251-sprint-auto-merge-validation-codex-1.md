## Plan validation (codex): 20261223-234251-sprint-auto-merge.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Merge safety] The final PR read does not bind the merge to the checked base. The base can change after that read, and `prAction()` performs additional asynchronous reads before `gh pr merge`; `--match-head-commit` checks the head, not the base — [plan:144](/Users/gorantubic/Workspace/claude-config/.plans/20261223-234251-sprint-auto-merge.md:144), [routes.mjs:354](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/routes.mjs:354), [routes.mjs:400](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/routes.mjs:400) — a PR could merge into the project base despite the stated limit. Specify an enforceable merge-time target guard and tests; if the available GitHub operation cannot enforce it, bring that limitation to the owner rather than promise the invariant.
- [Error handling] `prDetail()` can report success after its REST fallback fails to read check runs, statuses or reviews: failed reads become empty arrays — [routes.mjs:209](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/routes.mjs:209), [routes.mjs:219](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/routes.mjs:219), [routes.mjs:243](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/routes.mjs:243) — one successful passed check can mask an unread failed check or change request. Make the automatic merge reader fail closed on every required read and test partial failures.
- [Open questions] The proposed PR guard treats a `## Needs you` heading with no unchecked box as clear, but the ship workflow also permits plain-text owner questions under that heading when no decision sheet exists — [plan:135](/Users/gorantubic/Workspace/claude-config/.plans/20261223-234251-sprint-auto-merge.md:135), [skill-5-ship/SKILL.md:196](/Users/gorantubic/Workspace/claude-config/.claude/skills/skill-5-ship/SKILL.md:196) — an unanswered question can pass. Define a fail-closed parser for both supported PR-body formats and test plain-text questions, explicit no-question text and malformed sections.
- [Open questions] A ticket sub-issue read that returns 404 can be recorded as a successful empty read with `noSubs: true` — [gh-lists.mjs:222](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:222), [gh-lists.mjs:251](/Users/gorantubic/Workspace/claude-config/apps/dashboard/routes/gh-lists.mjs:251) — the proposed `questionHold()` checks errors and age but can treat unavailable questions as absent. Hold when sub-issue availability is unknown, including `noSubs` and held states, and test that case.
- [Concurrency] The setting, sprint status and Pause all are checked **before** an awaited PR read; the owner can switch off or pause during that read, and `prAction()` then awaits further work — [plan:144](/Users/gorantubic/Workspace/claude-config/.plans/20261223-234251-sprint-auto-merge.md:144), [routes.mjs:400](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/routes.mjs:400) — a merge can start after the owner stopped it. Define synchronization across dashboard instances and the action’s actual start, and test off, pause and end during the outstanding reads. Also serialize setting cleanup with changes: the plan has the route, watcher and proposal path all remove the setting ([plan:138](/Users/gorantubic/Workspace/claude-config/.plans/20261223-234251-sprint-auto-merge.md:138), [plan:141](/Users/gorantubic/Workspace/claude-config/.plans/20261223-234251-sprint-auto-merge.md:141), [plan:147](/Users/gorantubic/Workspace/claude-config/.plans/20261223-234251-sprint-auto-merge.md:147)).
- [Error responses] The new route writes files but does not specify how write failures reach the response. The central catch returns `String(e)` to the client — [server.mjs:705](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:705), [server.mjs:714](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:714) — filesystem errors can expose internal paths. Catch expected route failures at a named point, return fixed safe errors, and test them.
- [Release note] The plan specifies `audience: internal` for a new screen control and API — [plan:156](/Users/gorantubic/Workspace/claude-config/.plans/20261223-234251-sprint-auto-merge.md:156), [changelog.d/README.md:38](/Users/gorantubic/Workspace/claude-config/changelog.d/README.md:38) — the changelog rules require a customer-visible entry for this change. Use `both` and include the customer text.

### Non-blocking concerns

- [Side effects] `prAction()` also attempts to delete the remote head branch, pull the PR base into the main checkout and refresh the PR list — [routes.mjs:309](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/routes.mjs:309), [routes.mjs:419](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/pr/routes.mjs:419). Describe these inherited effects and how their notes reach the owner.

### Edge cases the plan should address

- A merge or ready request succeeds remotely but its response is lost — preserve an unconfirmed state and reconcile it from GitHub before retrying.
- A setting is turned off, a sprint ends, or the watcher lock is lost while a PR read or merge guard is in flight.
- A PR body, base, check or review changes after the last read but before GitHub accepts the merge.
- A ticket’s sub-issue endpoint returns 404 after a previously successful read, or before any successful read.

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
- [ ] Release note step present (or `no-changelog` justified)

The reference and wiring checks remain incomplete; they require a further pass after the blocking integration changes. The review was read-only; no live test was run.

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261223-234251-sprint-auto-merge.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify an enforceable guard that binds the merge to the checked sprint base at merge time, and test a base change after the final read. If GitHub cannot enforce that invariant with the available operation, bring the limitation to the owner instead of promising it. (evidence: apps/dashboard/features/pr/routes.mjs:354, apps/dashboard/features/pr/routes.mjs:400)
2. Make automatic merging fail closed when any required check-run, status or review read fails, including partial failures in the REST fallback; add tests. (evidence: apps/dashboard/features/pr/routes.mjs:209, apps/dashboard/features/pr/routes.mjs:219)
3. Parse both supported “Needs you” formats and hold on unanswered plain-text questions or malformed/unknown content; test those cases and explicit no-question content. (evidence: .claude/skills/skill-5-ship/SKILL.md:196)
4. Treat an unavailable ticket sub-issue list, including noSubs and held states, as unknown for automatic merging; add tests for 404 before and after a successful read. (evidence: apps/dashboard/routes/gh-lists.mjs:222, apps/dashboard/routes/gh-lists.mjs:251)
5. Synchronize setting changes, sprint pause/end, watcher ownership and the actual start of the merge across dashboard instances; serialize setting cleanup with setting changes. Test these changes during outstanding reads and guards. (evidence: .plans/20261223-234251-sprint-auto-merge.md:138, .plans/20261223-234251-sprint-auto-merge.md:141, .plans/20261223-234251-sprint-auto-merge.md:144, apps/dashboard/features/pr/routes.mjs:400)
6. Catch expected file-write failures at a named point in the new route, return fixed safe errors, and test that internal paths and exception text do not reach responses. (evidence: apps/dashboard/server.mjs:705, apps/dashboard/server.mjs:714)
7. Change the changelog entry to audience both and include customer-facing text for the new control and API. (evidence: changelog.d/README.md:38)

SHOULD FIX:
1. Describe the branch deletion, main-checkout pull and PR-list refresh inherited from prAction(), and say how the owner sees their notes. (evidence: apps/dashboard/features/pr/routes.mjs:309, apps/dashboard/features/pr/routes.mjs:419)

ADD THESE EDGE CASES:
- A ready or merge request succeeds remotely but its response is lost; reconcile before retrying.
- The owner turns the setting off, ends or pauses the sprint, or the watcher loses its lock during an outstanding read or guard.
- The PR body, base, checks or reviews change between the last read and GitHub accepting the merge.
- A ticket sub-issue endpoint returns 404 before or after a successful read.

Do not change anything the validation did not flag.
```