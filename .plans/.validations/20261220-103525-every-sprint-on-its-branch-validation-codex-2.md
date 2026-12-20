## Plan validation (codex): 20261220-103525-every-sprint-on-its-branch.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Race] The fresh-branch check does not cover the existing create-only push race. If another client creates the branch after the first lookup, `oneRepo()` returns `exists` after the failed push without checking its ancestry. It also ignores whether the branch fetch succeeded, so an ancestry check could read a stale local ref. The sprint could start on an unrelated branch. — `apps/dashboard/features/sprints/sprint-branch.mjs:103`, `apps/dashboard/features/sprints/sprint-branch.mjs:112`, `.plans/20261220-103525-every-sprint-on-its-branch.md:124` — Require a successful fetch and the fresh-branch check on every existing-branch path; test both the race and a failed fetch.
- [Event delivery] Confirm can succeed without sending its event. `ownsConductors()` accepts a dashboard when no live watcher owns the lock, but the moved status handler sends events only when `holdsLock()` is true. With the watcher disabled or before it takes the lock, branches and an active sprint can be written without waking the conductor. — `apps/dashboard/features/conductor/routes.mjs:32`, `apps/dashboard/features/watcher/watcher.mjs:752`, `apps/dashboard/features/sprints/routes.mjs:432` — Require ownership of the event-writing lock before successful Confirm, or specify another reliable event-delivery mechanism; test the no-lock case.
- [Security / project rule] The planned catch logs `redact(String(e.message || e))`. The dashboard rule requires fixed log text for git work because git or hook output can contain secrets that redaction does not recognize. — `.plans/20261220-103525-every-sprint-on-its-branch.md:127`, `apps/dashboard/AGENTS.md:50` — Log a fixed message and test that a thrown message is absent from both logs and responses.
- [Status transition] The plan explicitly skips checking the deadline and checkpoints after asynchronous git work. A git command can take up to 120 seconds, and repos run sequentially, so a valid checkpoint or deadline can pass before the sprint is made active. — `.plans/20261220-103525-every-sprint-on-its-branch.md:127`, `apps/dashboard/routes/worktrees.mjs:125`, `apps/dashboard/features/sprints/routes.mjs:423` — Recheck the time conditions immediately before the status write and test a delayed git operation that crosses a deadline or checkpoint.
- [Tests / project rule] All planned logic tests are in feature folders, while the root hard rule requires a test in `apps/dashboard/test/` or root `test/`, run with `npm test`. — `AGENTS.md:14`, `.plans/20261220-103525-every-sprint-on-its-branch.md:38` — Add meaningful coverage in a permitted test folder and include the full test-line command in verification.
- [Browser test] The test setup does not require the isolation check before clicking or posting. The dashboard rule requires proving that every project root in `/api/state` belongs to the test folder; otherwise a stale server on the selected port could receive the test’s writes. — `.plans/20261220-103525-every-sprint-on-its-branch.md:188`, `apps/dashboard/AGENTS.md:40` — Add that check before any browser action that writes.

### Non-blocking concerns

- [Documentation] The planned documentation edits do not explicitly cover the status-route paragraph that says only the Status line changes. That will be false for Confirm and End of a proposal. — `docs/plans-dashboard.md:1371` — Update that paragraph with the new behavior.
- [Tests] The existing engines test expects `Kind: long` before the Engines line; the plan changes the written value to `branch` but specifically calls out the ordering assertion in a different test file. — `apps/dashboard/features/sprints/sprints.test.mjs:256` — Update this assertion as part of the test changes.
- [Verification] The reported live sprint inventory was not verified: it is outside the repository and the review was limited to reading repository files. A separate authorized inventory would establish the current counts. — `.plans/20261220-103525-every-sprint-on-its-branch.md:25`

### Edge cases the plan should address

- A branch appears during a create-only push, or its fetch fails while a stale remote-tracking ref exists — neither case should activate the sprint without proving the branch is suitable.
- The watcher lock is absent when Confirm starts — the sprint must not become active without reliable conductor notification.
- A deadline or checkpoint passes while git runs — the sprint must remain proposed and be retryable after its time is edited.
- The sprint file changes or is discarded during git work — verify that no confirm event is sent and that a retry handles any branches already made.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-103525-every-sprint-on-its-branch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require a successful branch fetch and apply the fresh-branch ancestry check on every existing-branch path, including a branch created between lookup and create-only push. Add tests for that race and for a failed fetch with a stale tracking ref. (evidence: apps/dashboard/features/sprints/sprint-branch.mjs:103, apps/dashboard/features/sprints/sprint-branch.mjs:112, .plans/20261220-103525-every-sprint-on-its-branch.md:124)
2. Ensure successful Confirm reliably sends the conductor event: require the event-writing watcher lock or specify another reliable delivery mechanism. Test Confirm when no dashboard holds the watcher lock. (evidence: apps/dashboard/features/conductor/routes.mjs:32, apps/dashboard/features/watcher/watcher.mjs:752, apps/dashboard/features/sprints/routes.mjs:432)
3. Replace the planned exception-message log in Confirm with fixed text, and test that a thrown message appears in neither the log nor the response. (evidence: .plans/20261220-103525-every-sprint-on-its-branch.md:127, apps/dashboard/AGENTS.md:50)
4. Recheck the deadline and checkpoint times immediately before writing active status after git work. Add tests where the git work crosses each time boundary. (evidence: .plans/20261220-103525-every-sprint-on-its-branch.md:127, apps/dashboard/routes/worktrees.mjs:125, apps/dashboard/features/sprints/routes.mjs:423)
5. Add meaningful logic-change coverage in apps/dashboard/test/ or root test/, and include the full test-line command in verification so npm test runs that coverage. (evidence: AGENTS.md:14, .plans/20261220-103525-every-sprint-on-its-branch.md:38)
6. Before the browser test clicks or posts, check that every project root in the test dashboard's /api/state belongs to the test folder. (evidence: .plans/20261220-103525-every-sprint-on-its-branch.md:188, apps/dashboard/AGENTS.md:40)

SHOULD FIX:
1. Update the status-route documentation that says only the Status line changes, to describe Confirm and End of a proposal. (evidence: docs/plans-dashboard.md:1371)
2. Update the existing sprintText engines assertion to expect Kind: branch. (evidence: apps/dashboard/features/sprints/sprints.test.mjs:256)

ADD THESE EDGE CASES:
- A branch appears during a create-only push, or its fetch fails while a stale tracking ref exists.
- The watcher lock is absent when Confirm starts.
- A deadline or checkpoint passes during git work.
- The sprint file changes or is discarded during git work; verify event suppression and retry behavior.

The live sprint inventory was not verified in the repository-only review. Do not treat its counts as independently confirmed.

Do not change anything the validation did not flag.
```