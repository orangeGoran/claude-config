## Plan validation (codex): 20261203-150721-remove-pr-feedback-module.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The unattended run uses `git rm` for every retired path that exists, but an existing file can be untracked. `plan()` reports an orphan based on filesystem existence, while `git rm` requires a tracked path; the run would fail instead of completing the removal. — `skills/bootstrap-project/scripts/render.mjs:1236`; `.plans/20261203-150721-remove-pr-feedback-module.md:129` — Define how to delete and report tracked and untracked retired files, and test both cases.
- [Project rules] The interactive handoff specifies `git add -A -- <path>`, while the repository’s Git rule prohibits `git add -A`. — `.plans/20261203-150721-remove-pr-feedback-module.md:131`; `AGENTS.md:86` — Use a permitted path-scoped staging command for the deletion and verify that it stages the removed file.
- [Security and error handling] The symlink precheck treats every `lstatSync()` error as absence. A permission or I/O error can therefore bypass the intended pre-Claude check, rather than fail safely. — `.plans/20261203-150721-remove-pr-feedback-module.md:128`; `skills/bootstrap-project/scripts/render.mjs:1304` — Treat only a missing path as absent, propagate other errors, and cover the distinction in tests.

### Non-blocking concerns

- [Verification] The claim that all six registered projects had the retired key cannot be verified from the repository under this review’s limits. — `.plans/20261203-150721-remove-pr-feedback-module.md:39` — Confirm it during the fleet wave, as the plan proposes.
- [Test setup] The proposed retired-file-alone test uses `retire(t)` with its default key present, so it does not isolate a file-only upgrade. — `.plans/20261203-150721-remove-pr-feedback-module.md:157` — Use the helper’s no-key option and assert the key is absent before the run.
- [Rules] The changelog rules require `node .claude/scripts/changelog-validate.mjs --base origin/main`, but the plan’s verification commands do not include it. — `changelog.d/AGENTS.md:7` — Add the command to verification.

### Edge cases the plan should address

- A retired file exists but is untracked — the unattended run must complete and accurately report the deletion.
- A retired path cannot be inspected because of a permission or I/O error — the run must fail before applying changes.
- A retired file exists without the old module key — test this independently of the key-only case.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-150721-remove-pr-feedback-module.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how the unattended upgrade deletes and reports both tracked and untracked retired files, and add tests for both. The orphan row uses filesystem existence, but the planned git rm requires a tracked path (evidence: skills/bootstrap-project/scripts/render.mjs:1236; .plans/20261203-150721-remove-pr-feedback-module.md:129).
2. Replace the interactive git add -A handoff with a permitted path-scoped staging command and verify that it stages the deletion (evidence: .plans/20261203-150721-remove-pr-feedback-module.md:131; AGENTS.md:86).
3. Make the retired-path lstat check treat only a missing path as absent and propagate permission or I/O errors; add tests for that distinction (evidence: .plans/20261203-150721-remove-pr-feedback-module.md:128; skills/bootstrap-project/scripts/render.mjs:1304).

SHOULD FIX:
1. Make the retired-file-alone test use the helper's no-key option and assert that the key is absent before the run (evidence: .plans/20261203-150721-remove-pr-feedback-module.md:157).
2. Add the required changelog validation command to How to verify (evidence: changelog.d/AGENTS.md:7).
3. Keep the six-project claim marked for confirmation during the fleet wave; it was not verified in this review (evidence: .plans/20261203-150721-remove-pr-feedback-module.md:39).

ADD THESE EDGE CASES:
- An untracked retired file exists.
- A retired path cannot be inspected because of a permission or I/O error.
- A retired file exists without the old module key.

Do not change anything the validation did not flag.
```