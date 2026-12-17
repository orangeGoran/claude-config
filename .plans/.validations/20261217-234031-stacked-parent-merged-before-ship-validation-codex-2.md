## Plan validation (codex): 20261217-234031-stacked-parent-merged-before-ship.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Race condition] The parent branch can disappear after `ship.mjs base` reports `stack: kept` but before Ship fetches it. Ship then fails at the same point this plan is intended to fix. The plan checks once and leaves the existing merge step unchanged — `.plans/20261217-234031-stacked-parent-merged-before-ship.md:110`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:77` — recheck the parent state after a failed stacked-base fetch and retry with the switched base when appropriate.
- [Project rules] The plan adds a changelog entry but omits the required changelog validation command — `changelog.d/AGENTS.md:8`, `.plans/20261217-234031-stacked-parent-merged-before-ship.md:161` — add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification and require it to print `PASS`.

### Non-blocking concerns

- [Verification] The plan is written against PR #373, but its referenced child-plan file is absent from this checkout, and the proposed behavior of that branch could not be fully verified here — `.plans/20261217-234031-stacked-parent-merged-before-ship.md:29`. Revalidate the integration against the merged PR #373 files before implementation.
- [Test reliability] Making only the report file read-only does not reliably make an atomic rename fail; the write uses a temporary file in the parent directory — `skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:930`. Use a deterministic failure of the directory or inject a write failure.

### Edge cases the plan should address

- The parent branch is deleted between the successful existence check and Ship’s fetch — the run must recheck and switch without requiring a manual resume.
- The switch succeeds, but Ship or Finish stops before completing — a later resume must retain the switched base and avoid adding a second switch Timeline line.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-234031-stacked-parent-merged-before-ship.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Handle the race where the parent branch is deleted after the base check reports it present but before Ship fetches it. Recheck the parent state after a failed stacked-base fetch, switch when the parent merged, and retry with the final base. Add a test for that sequence. (evidence: .plans/20261217-234031-stacked-parent-merged-before-ship.md:110; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:77)
2. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification and require PASS for the new changelog entry. (evidence: changelog.d/AGENTS.md:8; .plans/20261217-234031-stacked-parent-merged-before-ship.md:161)

SHOULD FIX:
1. Revalidate the integration against PR #373 once its changes are merged; the referenced child-plan file is absent from this checkout. (evidence: .plans/20261217-234031-stacked-parent-merged-before-ship.md:29)
2. Make the atomic-write failure test deterministic: a read-only report file alone does not prevent replacement by rename. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:930)

ADD THESE EDGE CASES:
- The parent branch disappears between the existence check and Ship’s fetch.
- The switch succeeds, but Ship or Finish stops before completion; a later resume retains the switched base without a duplicate switch Timeline line.

Do not change anything the validation did not flag.
```