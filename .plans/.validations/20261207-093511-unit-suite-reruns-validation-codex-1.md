## Plan validation (codex): 20261207-093511-unit-suite-reruns.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Permissions] The scoped gate requires `git grep`, but the repository’s headless permissions do not allow it — [.plans/20261207-093511-unit-suite-reruns.md:94](.plans/20261207-093511-unit-suite-reruns.md:94), [.claude/settings.json:7](.claude/settings.json:7), [.claude/scripts/auto-pipeline.sh:71](.claude/scripts/auto-pipeline.sh:71) — a run that reaches the scoped branch can stop for permission. Add the narrow allow rule to the generated project permissions and this repository’s pipeline permissions, with tests.
- [Test selection] The basename search can select no relevant test even when one exists. The plan’s own example changes `skill-5-ship/SKILL.md`, but `test/bootstrap-project.test.mjs` refers separately to `skill-5-ship` and `SKILL.md`, not necessarily the changed file’s full path; other tests may refer to a module through an import or helper without naming its basename — [.plans/20261207-093511-unit-suite-reruns.md:18](.plans/20261207-093511-unit-suite-reruns.md:18), [.plans/20261207-093511-unit-suite-reruns.md:33](.plans/20261207-093511-unit-suite-reruns.md:33), [test/bootstrap-project.test.mjs:550](test/bootstrap-project.test.mjs:550) — merely logging an unmatched file can let the gate pass without testing the change. Define a reliable mapping or conservatively run the full suite when coverage cannot be established; test the fallback and the example.
- [Scope] The proposed list of changes uses `git diff --name-only origin/<base>...HEAD`, which excludes uncommitted review fixes and, after a merge, changes brought only by the base branch. `covers full` supplies only files changed since the last full mark, so files from the original change or merge that are unchanged since that mark can also be absent — [.plans/20261207-093511-unit-suite-reruns.md:33](.plans/20261207-093511-unit-suite-reruns.md:33), [.plans/20261201-163114-pipeline-diet-2-parent.md:43](.plans/20261201-163114-pipeline-diet-2-parent.md:43) — the scoped run can omit tests for files the parent plan requires it to cover. Specify how to collect the complete change and merged-file sets, including uncommitted edits, and test those cases.

### Non-blocking concerns

- [Verification] The plan waits for the handoff-default plan to merge, so the exact target paragraphs and their integration after that merge are not yet verified — [.plans/20261207-093511-unit-suite-reruns.md:7](.plans/20261207-093511-unit-suite-reruns.md:7). Recheck the target templates against the merged version before implementation.

### Edge cases the plan should address

- A changed file has no discoverable test, or the selected set is empty — the gate needs an explicit safe fallback.
- A changed path is untracked, deleted, renamed, or contains a newline — the selection must preserve the correct paths and handle the `show()` encoding.
- A scoped test fails or its command cannot run — the gate must not record a passing skip or reuse stale full-suite evidence.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-093511-unit-suite-reruns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add a narrow headless allow rule for the proposed git grep command to generated project permissions and this repository’s pipeline permissions, with tests. The scoped gate otherwise can stop for permission (evidence: .plans/20261207-093511-unit-suite-reruns.md:94, .claude/settings.json:7, .claude/scripts/auto-pipeline.sh:71).
2. Define a reliable test mapping, or fall back to the full suite when coverage cannot be established. Test the fallback and the plan’s skill-5-ship example; logging an unmatched file alone does not establish test coverage (evidence: .plans/20261207-093511-unit-suite-reruns.md:18, .plans/20261207-093511-unit-suite-reruns.md:33, test/bootstrap-project.test.mjs:550).
3. Specify how the scoped gate collects the complete change and merged-file sets, including uncommitted edits and files unchanged since the last full mark. Add tests for those cases (evidence: .plans/20261207-093511-unit-suite-reruns.md:33, .plans/20261201-163114-pipeline-diet-2-parent.md:43).

SHOULD FIX:
1. Recheck the target template paragraphs against the handoff-default plan after it merges, before implementation (evidence: .plans/20261207-093511-unit-suite-reruns.md:7).

ADD THESE EDGE CASES:
- A changed file has no discoverable test, or the selected test set is empty.
- A changed path is untracked, deleted, renamed, or contains a newline; preserve its identity through selection and show() encoding.
- A scoped test fails or its command cannot run; do not report a passing skip or reuse stale evidence.

Do not change anything the validation did not flag.
```