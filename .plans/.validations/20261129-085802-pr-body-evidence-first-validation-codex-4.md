## Plan validation (codex): 20261129-085802-pr-body-evidence-first.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The dashboard does not display the proposed PR body as the plan assumes. With a decision sheet, it puts only the first marked part in the visible decisions box and folds the rest under “Full PR description” by default; its Markdown renderer also turns image syntax into links rather than displaying the pictures. The Screens, Findings and Architecture sections therefore are not immediately visible in the dashboard, and the pictures cannot be inspected there — `apps/dashboard/page/app.js:174`, `apps/dashboard/page/app.js:2047`, `apps/dashboard/page/app.js:2061` — define and test the dashboard behavior needed for the evidence-first view, or explicitly resolve that limitation with the owner.
- [Data safety] The proposed board update can overwrite a decision tick made after the live-body read. Comparing the body *after* the edit with the earlier read cannot detect that lost tick: the edit has already restored the old value — `.plans/20261129-085802-pr-body-evidence-first.md:125` — use a concurrency-safe update or avoid rewriting the body for board results; test an owner edit between read and write.
- [Discrepancy] The verification commands require zero matches for the old Browser test wording, but plain `grep` exits 1 on zero matches. The plan labels exit 1 a pass while the validation workflow requires commands that can fail and treats command exit status as evidence — `.plans/20261129-085802-pr-body-evidence-first.md:180` — replace the searches with a check whose exit status is zero only for no matches and nonzero for matches or errors, while respecting the repository’s command rules.
- [Missing input] The Summary instruction finds added changelog entries with a committed `origin/<base>...HEAD` diff, but `/pr-feedback` copies the entry again before its Step 6 push and can encounter a newly added or changed entry in the working tree. The plan does not define how to handle an uncommitted new entry, a missing entry without `no-changelog`, or multiple entry markers on a later rewrite — `.plans/20261129-085802-pr-body-evidence-first.md:110`, `.plans/20261129-085802-pr-body-evidence-first.md:128`, `skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:127` — define a single source-selection and failure rule for these cases and cover them in tests.

### Non-blocking concerns

- [Reporting] `Checks: all passed (<n> skipped: <names>)` calls all checks passed even when some did not run — `.plans/20261129-085802-pr-body-evidence-first.md:47` — use wording that reports passed and skipped checks without calling skipped checks passes.
- [Dependency] The split assumes the preceding decision-policy plan lands with the exact sheet headings and preservation rules described here — `.plans/20261129-085802-pr-body-evidence-first.md:5`, `.plans/20261129-085802-pr-body-evidence-first.md:24` — revalidate the integration against its merged result before implementation.

### Edge cases the plan should address

- An owner edits or unticks a decision while the board step prepares its PR-body update — the update must not silently restore the earlier value.
- Multiple changelog entries, an uncommitted new entry, or no entry and no `no-changelog` label — the Summary needs a deterministic source and an explicit failure outcome.
- A dashboard PR with a decision sheet and image evidence — verify initial visibility and that the owner can inspect the images.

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
- [ ] “How to verify” commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085802-pr-body-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define and test the dashboard behavior needed to show the evidence-first PR body and its pictures, or resolve the limitation with the owner. The dashboard folds the full description by default when a decision sheet exists, and its Markdown renderer does not render image syntax as images. (evidence: apps/dashboard/page/app.js:174, apps/dashboard/page/app.js:2047, apps/dashboard/page/app.js:2061)
2. Replace the board step’s read/edit/compare sequence with a concurrency-safe update or avoid rewriting the body for board results. Cover an owner tick or untick between the read and write; comparing after the overwrite with the earlier read cannot detect the lost change. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:125)
3. Replace the zero-match grep verification with a check that exits successfully only when there are no matches and fails for matches or errors, while respecting the repository’s command rules. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:180)
4. Define and test changelog source selection for an uncommitted new entry, no entry without a no-changelog label, and multiple entries or markers on subsequent rewrites. The committed HEAD diff alone does not cover every working-tree state. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:110, .plans/20261129-085802-pr-body-evidence-first.md:128, skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:127)

SHOULD FIX:
1. Change the Checks line wording so skipped checks are not described as passed. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:47)
2. Revalidate the split-sheet integration against the merged decision-policy plan before implementation. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:5, .plans/20261129-085802-pr-body-evidence-first.md:24)

ADD THESE EDGE CASES:
- An owner edits or unticks a decision while the board step prepares an update.
- Multiple changelog entries, an uncommitted new entry, and no entry without a no-changelog label.
- A dashboard PR with a decision sheet and image evidence: check initial visibility and image inspection.

Do not change anything the validation did not flag.
```