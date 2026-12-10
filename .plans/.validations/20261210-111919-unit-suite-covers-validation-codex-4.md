## Plan validation (codex): 20261210-111919-unit-suite-covers.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Failure recovery] The plan disables **Covers** after a failed full run, but still runs `check full` first. If an earlier green mark exists and a fix restores the tree to that mark, `check full` exits 0 and skips the required rerun. The existing Final run returns immediately on that result, before the proposed Covers condition is reached — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:155`, `.plans/20261210-111919-unit-suite-covers.md:108` — Make the persisted failure state bypass green-mark reuse as well as Covers until a subsequent full run passes; add a test for a failed run followed by a fix that restores the marked tree.

- [Ignored paths] The plan says a configured pattern can make `.plans/` or `changelog.d/` count, but preserves `check full` as the first, unconditional exit. Marks exclude those paths, so after a green mark, a change only to a configured ignored path makes `check full` exit 0 before `covers full` can inspect it — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:95`, `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:220`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:155` — Check configured ignored paths before accepting reuse, or otherwise make reuse account for them; test the complete Final run decision with a green mark and a matching ignored-path change.

### Non-blocking concerns

- [Reporting] The Scoped gate still describes files without scoped tests as ones “the final run covers,” although the proposed Final run can skip them — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:152` — Update the Timeline wording so it does not promise a run that may be skipped.

### Edge cases the plan should address

- A full run fails after an earlier green mark, and its fix restores the marked tree — the next run must still establish a green result.
- A configured ignored path changes after a green mark, with no other counted change — the suite must run.
- A run resumes after either condition — it must make the same decision using persisted state.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-111919-unit-suite-covers.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the persisted failed-full-run state bypass check full reuse as well as Covers until a subsequent full run passes. Add a test where an earlier green mark exists, a later full run fails, and a fix restores the marked tree; the suite must run again, including after a resume. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:155, .plans/20261210-111919-unit-suite-covers.md:108)
2. Make the Final run account for configured .plans/ and changelog.d/ patterns before accepting check full reuse. Add a test of the complete decision with a green mark and a matching ignored-path change, including after a resume. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:95, skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:220, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:155)

SHOULD FIX:
1. Update the Scoped gate Timeline wording that says the final run covers files without scoped tests, because the Final run can now skip. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:152)

ADD THESE EDGE CASES:
- A failed full run followed by a fix that restores an earlier green mark, including after a resume.
- A configured ignored path changed after a green mark with no other counted change, including after a resume.

Do not change anything the validation did not flag.
```