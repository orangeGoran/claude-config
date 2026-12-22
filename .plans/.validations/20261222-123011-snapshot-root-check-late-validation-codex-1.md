## Plan validation (codex): 20261222-123011-snapshot-root-check-late.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Timing] The offer still awaits `projectOf()` before starting the timed root check. Its origin lookups use `gitRaw`’s 60-second default, while the wrapper times out after 2 seconds — `apps/dashboard/features/test-workers/routes.mjs:408`, `apps/dashboard/features/test-workers/routes.mjs:520`, `apps/dashboard/server.mjs:423`, `.claude/scripts/check-slot-remote.mjs:332` — a slow cold origin lookup can still make the offer time out before the planned 1-second response or 10-second fallback applies. Bound the complete offer path, including project lookup, while preserving the project access check; test a held origin lookup and its eventual recovery.

- [Logging] The proposed log is based on the current root check rather than the job’s actual outcome. A pending `ahead` check is labeled `root check timeout` before its 10-second limit, and a repeated offer can return an existing snapshot reservation even if the new check is pending or fails — `.plans/20261222-123011-snapshot-root-check-late.md:102`, `apps/dashboard/features/test-workers/book.mjs:529` — this can report a timeout or patch that did not occur. Conversely, a good root can be reserved as a patch for a worker without snapshot capability, with no planned reason logged — `apps/dashboard/features/test-workers/book.mjs:424`. Give one owner responsibility for logging the actual reservation outcome and reason, including queued jobs and repeated offers.

- [Tests] The planned concurrent test uses a harness with one shared `answer` and `spec` for all calls — `apps/dashboard/features/test-workers/routes-snapshot.test.mjs:51`, `apps/dashboard/features/test-workers/routes-snapshot.test.mjs:54` — concurrent handlers can overwrite each other’s results, so checking ten returned values does not prove that each offer got the correct response. Change the harness to capture each response and offer independently, then assert the result for every ID.

- [Project rules] The plan puts all new logic tests beside the feature module — `.plans/20261222-123011-snapshot-root-check-late.md:51` — but the root hard rule requires a logic-change test in `apps/<app>/test/` or the root `test/`, run by `npm test` — `AGENTS.md:14`. Add a meaningful test in an allowed location and include it in scoped verification, while respecting the dashboard’s feature-import rule.

- [Release note] The plan fixes `audience: internal` even though it changes user-visible worker behavior and an endpoint response — `.plans/20261222-123011-snapshot-root-check-late.md:108` — the invoked changelog skill requires `both` for a user-visible behavior change, including an English customer note — `.claude/skills/changelog-entry/SKILL.md:27`. Set the audience to `both` and provide the customer note.

### Non-blocking concerns

- [Test limits] One existing test constructs `testWorkersRoutes()` directly with a long `rootCheckMs`, outside the `build()` helper — `apps/dashboard/features/test-workers/routes-snapshot.test.mjs:195`. Give that test a long `rootLimitMs` too, so it remains resilient under load.
- [Evidence] The plan’s historical load measurements and stated cause of the 12:18 jobs were not independently verified in this read-only review. Reproducing or observing them during an authorized run would establish them.

### Edge cases the plan should address

- An origin lookup hangs or completes after the offer deadline — the access check and response deadline must both hold.
- A retry arrives for an existing queued, reserved or ended ID while a new check is pending — preserve the book’s answer without a false or duplicate patch log.
- A queued eligible job is later reserved by a patch-only worker, or is canceled before reservation — log the actual outcome once.
- A timed-out background check finishes after a newer check starts — its late result must not overwrite the newer result.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261222-123011-snapshot-root-check-late.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Bound the complete offer path, including projectOf() and cold origin lookups, while preserving the project access check. Specify how a late or hung lookup responds and recovers, and add tests for both. The current handler awaits projectOf() before the root-check timer, originOf() uses gitRaw's 60-second default, and the wrapper times out after 2 seconds. (evidence: apps/dashboard/features/test-workers/routes.mjs:408, apps/dashboard/features/test-workers/routes.mjs:520, apps/dashboard/server.mjs:423, .claude/scripts/check-slot-remote.mjs:332)
2. Make one owner log the actual reservation outcome and reason, including queued jobs, patch-only workers and repeated offers. Do not call a still-pending ahead check a timeout or log a patch for an existing snapshot reservation. Add tests for these cases and duplicate logs. (evidence: .plans/20261222-123011-snapshot-root-check-late.md:102, apps/dashboard/features/test-workers/book.mjs:424, apps/dashboard/features/test-workers/book.mjs:529)
3. Change the concurrent test harness to capture the response and offered spec independently for each request, then assert the outcome for every ID. The current harness shares both values across calls. (evidence: apps/dashboard/features/test-workers/routes-snapshot.test.mjs:51, apps/dashboard/features/test-workers/routes-snapshot.test.mjs:54)
4. Add a meaningful logic-change test in apps/dashboard/test/ or the root test/, include it in scoped verification, and respect the dashboard feature-import rule. The planned feature-local tests alone do not meet the root hard rule. (evidence: AGENTS.md:14, apps/dashboard/AGENTS.md:14, .plans/20261222-123011-snapshot-root-check-late.md:51)
5. Change the release-note audience to both and include an English customer note for the user-visible behavior change, as required by the invoked changelog skill. (evidence: .plans/20261222-123011-snapshot-root-check-late.md:108, .claude/skills/changelog-entry/SKILL.md:27)

SHOULD FIX:
1. Give the existing test that constructs testWorkersRoutes() directly a long rootLimitMs, as well as rootCheckMs, so ordinary real git work remains resilient under load. (evidence: apps/dashboard/features/test-workers/routes-snapshot.test.mjs:195, apps/dashboard/AGENTS.md:26)

ADD THESE EDGE CASES:
- An origin lookup hangs or completes after the offer deadline.
- A repeated offer names an existing queued, reserved or ended ID while a new root check is pending.
- A queued eligible job is later reserved by a patch-only worker, or is canceled before reservation.
- A timed-out background check finishes after a newer check starts and must not overwrite its result.

Do not change anything the validation did not flag.
```