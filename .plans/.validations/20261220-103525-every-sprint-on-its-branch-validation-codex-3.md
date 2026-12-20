## Plan validation (codex): 20261220-103525-every-sprint-on-its-branch.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Branch reuse] The proposed ancestor check accepts a branch whose commits have already been merged into the base. It can therefore reuse an old sprint branch that is behind the current base, although the plan says a fresh sprint starts from the base and an existing branch with its own commits is refused. The existing branch maker never moves an existing branch. — `.plans/20261220-103525-every-sprint-on-its-branch.md:124`, `apps/dashboard/features/sprints/sprint-branch.mjs:97` — Define how to distinguish branches made by the current failed Confirm from unrelated or historical branches, and test a merged old branch and a retry after the base advances.

- [Compatibility] A queued `sprint-confirmed` event from before this change can have `kind: 'long'` without `branch`; it still requires the conductor to make the branches. The new unconditional instruction says the dashboard already made them, so the conductor can skip that work. — `apps/dashboard/features/conductor/conductor.mjs:198`, `docs/plans-dashboard.md:1203`, `.plans/20261220-103525-every-sprint-on-its-branch.md:131` — Preserve the old branch-making behavior for legacy events, and test delivery of an event queued before the change.

- [Error handling] The dialog only specifies handling an `error` field. The shared `post()` can instead return `{ ok: false, output }` when the response is not JSON, including when the server is restarting. Treating that as success can close the dialog even though the sprint did not start. — `apps/dashboard/page/js/main.js:292`, `.plans/20261220-103525-every-sprint-on-its-branch.md:135` — Require an explicit `ok: true` before closing, show other answers as failures, and test this response.

- [Test correctness] The planned deadline and checkpoint test edits the file during Git work but expects the original snapshot’s time check to report that the new deadline passed. The route checks the parsed snapshot, and its guarded write detects a changed file; the specified test therefore cannot establish the intended elapsed-time behavior. — `apps/dashboard/features/sprints/routes.mjs:410`, `apps/dashboard/features/conductor/conductor.mjs:754`, `.plans/20261220-103525-every-sprint-on-its-branch.md:157` — Test time passing with a controlled clock, and separately test an edit during Git work and its conflict response.

- [Project rules] The plan places its server-logic tests in feature folders only, while the root hard rule requires tests in `apps/dashboard/test/` or root `test/`, run with `npm test`. — `AGENTS.md:14`, `.plans/20261220-103525-every-sprint-on-its-branch.md:38` — Add rule-compliant tests and verification through the full test-line command.

### Non-blocking concerns

- [Accessibility] The shared dialog is labelled by `boarddlgt`, but the new dialog step does not specify that ID for its title. — `apps/dashboard/page/page.html:95`, `.plans/20261220-103525-every-sprint-on-its-branch.md:135` — Give the title that ID and check the accessible name.

- [Parent plan] The proposed child identifier `3d-4` already identifies ordered merge-back. — `.plans/20261129-172836-conductor-parent.md:53`, `.plans/20261220-103525-every-sprint-on-its-branch.md:139` — Use an unused identifier.

- [Verification limit] The plan’s count and status of live sprint files were not verified during this read-only repository review. — `.plans/20261220-103525-every-sprint-on-its-branch.md:25` — A fresh, privacy-preserving inventory would establish the current state.

### Edge cases the plan should address

- A previous sprint branch is already merged into the base, or the base advances after a partial Confirm.
- A legacy confirmation event remains queued across the dashboard restart.
- The server returns a non-JSON response or becomes unavailable while Confirm is pending.
- A deadline passes during Git work; separately, the sprint file is edited during that work.
- Two Confirm requests overlap between per-repo locks and the final guarded write.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261220-103525-every-sprint-on-its-branch.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how Confirm distinguishes branches made by its own failed attempt from unrelated or historical branches. Do not accept an old merged branch merely because it is an ancestor of the base. Add tests for that case and for a retry after the base advances. (evidence: .plans/20261220-103525-every-sprint-on-its-branch.md:124; apps/dashboard/features/sprints/sprint-branch.mjs:97)
2. Preserve branch creation for legacy queued sprint-confirmed events that have kind long but no branch field. Test an event queued before the change and delivered after it. (evidence: apps/dashboard/features/conductor/conductor.mjs:198; docs/plans-dashboard.md:1203; .plans/20261220-103525-every-sprint-on-its-branch.md:131)
3. Make the dialog close only on an explicit ok: true. Show ok: false, output-only, missing and malformed answers as failures in the dialog, and test the shared post helper’s non-JSON response. (evidence: apps/dashboard/page/js/main.js:292; .plans/20261220-103525-every-sprint-on-its-branch.md:135)
4. Test deadline and checkpoint expiry during Git work with a controlled clock. Separately test an edit to the sprint file during Git work and the guarded-write conflict response. (evidence: apps/dashboard/features/sprints/routes.mjs:410; apps/dashboard/features/conductor/conductor.mjs:754; .plans/20261220-103525-every-sprint-on-its-branch.md:157)
5. Add server-logic tests in apps/dashboard/test/ or root test/ as required by the root hard rule, and verify them through the full test-line command that runs npm test. (evidence: AGENTS.md:14; .plans/20261220-103525-every-sprint-on-its-branch.md:38)

SHOULD FIX:
1. Give the new dialog title the ID boarddlgt and test its accessible name. (evidence: apps/dashboard/page/page.html:95; .plans/20261220-103525-every-sprint-on-its-branch.md:135)
2. Use an unused child-plan identifier in the parent plan; 3d-4 already names ordered merge-back. (evidence: .plans/20261129-172836-conductor-parent.md:53; .plans/20261220-103525-every-sprint-on-its-branch.md:139)
3. Treat the live sprint inventory as unverified unless a fresh privacy-preserving inventory confirms it. (evidence: .plans/20261220-103525-every-sprint-on-its-branch.md:25)

ADD THESE EDGE CASES:
- An old sprint branch was merged into the base, or the base advances after a partial Confirm.
- A legacy sprint-confirmed event remains queued across the restart.
- The server returns a non-JSON response or becomes unavailable while Confirm is pending.
- A deadline passes during Git work; separately, the sprint file changes during that work.
- Two Confirm requests overlap between per-repo locks and the final guarded write.

Do not change anything the validation did not flag.
```