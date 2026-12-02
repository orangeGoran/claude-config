## Plan validation (codex): 20261201-163115-suite-marks.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The fallback for a version file absent from the mark compares its versionless working-tree hash with the ordinary Git blob hash at the base. A version-only edit to an initially unchanged `package.json` therefore reports a change, contrary to the stated goal and test — `.plans/20261201-163115-suite-marks.md:88`, `.plans/20261201-163115-suite-marks.md:93`, `.plans/20261201-163115-suite-marks.md:120` — Read and normalize the base version file with the same algorithm before comparing it.
- [Correctness] Marks survive beside the report, but the plan does not invalidate an old mark when a new run starts or when `record` fails. A failed record is explicitly allowed to continue on the assumption that later gates will run the suite; an existing mark can instead return unchanged, including on a later run of the same slug — `.plans/20261201-163115-suite-marks.md:91`, `.plans/20261201-163115-suite-marks.md:98`, `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:625` — Define mark ownership and invalidation for fresh runs and failed records, preserve valid marks only for the intended resume, and test those cases.
- [Correctness] Both suite marks are recorded only after `/skill-3-test` returns. That skill runs full commands sequentially and can fix failures between runs; the final tree can therefore differ from the tree on which the earlier suite passed. Recording both against the final tree can falsely authorize a skip — `.plans/20261201-163115-suite-marks.md:98`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:3` — Record each suite against its actual passing tree, or prove that tree is unchanged before recording it; cover a later suite changing files.
- [Correctness] The specified path discovery uses line-oriented, trimmed Git output without disabling Git’s pathname quoting, and the mark hashes content alone. Quoted or newline-containing paths can be misread, while executable-bit and symlink changes can affect a test run without a reliable content-hash difference — `.plans/20261201-163115-suite-marks.md:86`, `.plans/20261201-163115-suite-marks.md:87`, `.plans/20261201-163115-suite-marks.md:89` — Use NUL-delimited paths and compare file type and relevant mode as well as content, with tests for these cases.

### Non-blocking concerns

- [Documentation] The checklist also tells upgrades which command rows are standard and must not be copied as project-specific rows; it currently names only the two `run-usage` rows — `skills/bootstrap-project/references/checklist.md:74` — Add the new rows to that guidance.
- [Verification] The plan says the project has no HTTP API, but the dashboard documents one — `.plans/20261201-163115-suite-marks.md:136`, `docs/plans-dashboard.md` — State that this change adds or changes no endpoint.

### Edge cases the plan should address

- A missing or malformed mark, a Git read failure, or mismatched mark metadata must never produce a successful reuse decision.
- A recorded file is renamed, changes type or executable mode, or has whitespace or a newline in its name.
- A fresh run reuses a slug whose prior mark still exists; a resumed run retains only evidence belonging to that run.
- A later full suite or its fix loop changes the tree after an earlier full suite passes.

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
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261201-163115-suite-marks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Compare a version file absent from the mark against a base version file normalized with the same versionless algorithm, and test a version-only edit when the file was unchanged at record time. (evidence: .plans/20261201-163115-suite-marks.md:88, .plans/20261201-163115-suite-marks.md:93, .plans/20261201-163115-suite-marks.md:120)
2. Define mark ownership and invalidate stale marks on fresh runs and failed records, while retaining valid evidence for the intended resume; test a reused slug and a failed record with an existing mark. (evidence: .plans/20261201-163115-suite-marks.md:91, .plans/20261201-163115-suite-marks.md:98, skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:625)
3. Record each suite against the tree on which that suite passed, or verify that the tree has not changed before recording it; test a later suite or its fix loop changing files after an earlier suite passes. (evidence: .plans/20261201-163115-suite-marks.md:98, skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:3)
4. Use NUL-delimited Git path output and include file type and relevant mode in comparisons; add tests for quoted or newline-containing names, executable-bit changes and symlinks. (evidence: .plans/20261201-163115-suite-marks.md:86, .plans/20261201-163115-suite-marks.md:87, .plans/20261201-163115-suite-marks.md:89)

SHOULD FIX:
1. Update the checklist guidance that identifies standard command rows so upgrades do not copy the suite-mark rows as project-specific commands. (evidence: skills/bootstrap-project/references/checklist.md:74)
2. Replace the claim that the project has no HTTP API with the fact that this change adds or changes no endpoint. (evidence: .plans/20261201-163115-suite-marks.md:136, docs/plans-dashboard.md)

ADD THESE EDGE CASES:
- Missing or malformed marks, Git read failures and mismatched mark metadata must not permit reuse.
- Renamed files, type or executable-mode changes, and names containing whitespace or newlines.
- A fresh run with a prior mark for the same slug, and a resume that retains only its own valid evidence.
- A later suite or fix loop changes the tree after an earlier suite passes.

Do not change anything the validation did not flag.
```