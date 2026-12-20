## Plan validation (codex): 20261220-102518-run-start-resume-reliability.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Logic] The proposed `kind in kinds` checks array property names, not whether the array contains the kind. Repeated holds append duplicates on every tick, so `kinds` grows without bound and contradicts the specified deduplication test — `.plans/20261220-102518-run-start-resume-reliability.md:125` — use `kinds.includes(kind)` for both the record and event decisions.
- [Integration] The proposed `refused` branch cannot observe a launcher that starts and then fails. `resumeRun()` returns `{ ok: true }` immediately after spawning; the exit handler records failure later, and watcher step 3b owns its retries — `apps/dashboard/features/launch/routes.mjs:83`, `apps/dashboard/features/launch/routes.mjs:153`, `apps/dashboard/features/watcher/watcher.mjs:220` — handle asynchronous launcher failures where step 3b observes them, preserve its retry limit, and test the event and displayed reason across retries.
- [Stale state] A saved gate hold can remain displayed after the reason changes. The plan updates holds only for a due resume, but `limitResumeDue()` returns false during a quota hold or after a failed retry reaches its limit; the proposed cleanup retains the record while the same failed stop remains — `apps/dashboard/features/watcher/limit-resume.mjs:59`, `.plans/20261220-102518-run-start-resume-reliability.md:128` — define how the current reason is updated or cleared when a stop is no longer due, and test transitions from a gate hold to a quota hold and exhausted retries.
- [Engine preservation] Filtering characters from step values can turn an invalid value into a valid engine. For example, `co$dex` becomes `codex` in the saved file, although the current launcher selects Codex only for an exact match — `.plans/20261220-102518-run-start-resume-reliability.md:134`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:970` — preserve exact engine selection with validation or a safe encoding, and test invalid values that would become valid after filtering.
- [Project rule] The verification section omits the required changelog validation command — `changelog.d/AGENTS.md:8`, `.plans/20261220-102518-run-start-resume-reliability.md:182` — add `node .claude/scripts/changelog-validate.mjs --base origin/main` and require `PASS`. The command has an allow rule in `.claude/settings.json:53`.

### Non-blocking concerns

- [Accuracy] D6 says the file is saved before an early preflight failure, but the specified save point follows launcher preflight. A resume also requires an existing worktree and report — `.plans/20261220-102518-run-start-resume-reliability.md:33`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1775`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1587` — describe the failures the saved file can actually cover.
- [Browser test] The comparison uses a fixture in an isolated test dashboard but expects the old app at port 4899 to show that fixture. The plan does not establish that the old app has the same data — `.plans/20261220-102518-run-start-resume-reliability.md:175` — use isolated baseline and changed dashboards with equivalent fixtures.
- [Verification limit] The plan’s claim about existing production watcher records was not verified. Reading the named state file is outside this review’s repository-only scope; a separate authorized inspection of those records would prove it — `.plans/20261220-102518-run-start-resume-reliability.md:21`.

### Edge cases the plan should address

- A saved note near the 160-character limit, followed by two restores — truncation must not cause the restore suffix to be appended repeatedly.
- A failed start whose launch record is still present in the plan snapshot — deleting the map entry does not change `p.launch` in that snapshot, and `canAutoLaunch()` checks it. Test when the retry can start — `apps/dashboard/core/watch.mjs:299`, `apps/dashboard/features/watcher/watcher.mjs:103`.
- A failed engine-file write or rename — keep the last complete file and do not leave partial data for a later resume.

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
- [ ] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-102518-run-start-resume-reliability.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace `kind in kinds` with an array membership check in resumeHeldNext(), so repeated holds do not append duplicate kinds. Keep the existing deduplication tests. (evidence: .plans/20261220-102518-run-start-resume-reliability.md:125)
2. Handle launcher failures when watcher step 3b observes the asynchronous launcher result, rather than expecting resumeRun() to return that failure. Preserve the existing retry limit and add tests for the held event and displayed reason across retries. (evidence: apps/dashboard/features/launch/routes.mjs:83, apps/dashboard/features/launch/routes.mjs:153, apps/dashboard/features/watcher/watcher.mjs:220)
3. Define how a saved hold reason is updated or cleared when the same stopped run is no longer due, including a quota hold and exhausted retries. Add transition tests so the row cannot keep an obsolete gate reason. (evidence: apps/dashboard/features/watcher/limit-resume.mjs:59, .plans/20261220-102518-run-start-resume-reliability.md:128)
4. Preserve exact engine selection when saving and restoring values: do not let character filtering turn an invalid value such as `co$dex` into `codex`. Specify validation or safe encoding and add a test for this case. (evidence: .plans/20261220-102518-run-start-resume-reliability.md:134, skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:970)
5. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to How to verify and require PASS. (evidence: changelog.d/AGENTS.md:8, .claude/settings.json:53)

SHOULD FIX:
1. Correct D6's claim about preflight failures: the planned save point follows launcher preflight, and resume requires a worktree and report. State which failures the file can cover. (evidence: .plans/20261220-102518-run-start-resume-reliability.md:33, skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1775, skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1587)
2. Use isolated baseline and changed dashboards with equivalent fixtures for the browser comparison, rather than assuming the live app on port 4899 has the test fixture. (evidence: .plans/20261220-102518-run-start-resume-reliability.md:175)
3. Treat the production watcher-record claim as unverified unless it is established by a separate authorized inspection. (evidence: .plans/20261220-102518-run-start-resume-reliability.md:21)

ADD THESE EDGE CASES:
- A note near the 160-character limit followed by two restores: the restore suffix appears once.
- A failed launch still present in the plan snapshot after its map entry is deleted: test when the retry can start. (evidence: apps/dashboard/core/watch.mjs:299, apps/dashboard/features/watcher/watcher.mjs:103)
- A failed engine-file write or rename: retain the last complete file and prevent a later resume from reading partial data.

Do not change anything the validation did not flag.
```