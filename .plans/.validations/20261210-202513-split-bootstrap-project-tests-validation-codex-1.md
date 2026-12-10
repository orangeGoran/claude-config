## Plan validation (codex): 20261210-202513-split-bootstrap-project-tests.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Headless permissions] Both `node -e` commands in How to verify lack an allow rule. The baseline uses another `node -e`, and step 5 also calls `wc -l` and `node --check` without matching rules — `.plans/20261210-202513-split-bootstrap-project-tests.md:91`, `:95`, `:131`, `:132`; `.claude/settings.json:33`; `.claude/scripts/auto-pipeline.sh:71` — the headless run can stop for permission. Replace these with approved commands or add appropriately scoped command and allow rules.
- [Test setup] The failing-second-file case commits the new file only in the clone, but the collector creates its worktree from `origin/main` — `.plans/20261210-202513-split-bootstrap-project-tests.md:108`; `skills/bootstrap-project/scripts/collect-run.mjs:575`, `:652` — the worktree will not contain the failing file, so the case cannot verify the new gate. Push the fixture commit to the throwaway origin before the run.
- [Verification] The plan records a count, not the promised sorted list of test titles, and later checks only counts and passing results — `.plans/20261210-202513-split-bootstrap-project-tests.md:91`, `:96`, `:109` — a deleted test replaced by a duplicate, or a changed body that still passes, can escape the stated pure-move check. Record and compare the test titles and test bodies before and after the move.

### Non-blocking concerns

- [Goal] The fresh-sessions section alone spans more than 800 lines before its new imports, while the big-file guard applies above 800 lines — `test/bootstrap-project.test.mjs:4341`, `:5195`; `skills/bootstrap-project/templates/core/dot-claude/scripts/big-file-guard.mjs:36` — clarify that this file still requires ranged reads, or revise its split and size check if whole-file reads are required.
- [Verification] The documentation `grep` succeeds if the text appears in either named file; it does not prove that both were updated — `.plans/20261210-202513-split-bootstrap-project-tests.md:135` — check each file separately.
- [Evidence] The historical read rankings and the absence of the external big-file log were not verified in this read-only review. Reproduce the stated log analysis and inspect that log during the plan run if those claims need confirmation.

### Edge cases the plan should address

- No matching bootstrap test files — do not invoke `node --test` with an empty file list, which would change the scope of the verification gate; fail with a clear error instead.
- A new matching file added after the initial split — verify that discovery includes it and that the collector reports a failure from it.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-202513-split-bootstrap-project-tests.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the unapproved node -e, wc -l and node --check commands with approved commands, or add appropriately scoped command and allow rules for the headless run. (evidence: .plans/20261210-202513-split-bootstrap-project-tests.md:91, :95, :131, :132; .claude/settings.json:33; .claude/scripts/auto-pipeline.sh:71)
2. Push the failing-second-file fixture commit to the throwaway origin before invoking the collector, so its worktree contains the file. (evidence: .plans/20261210-202513-split-bootstrap-project-tests.md:108; skills/bootstrap-project/scripts/collect-run.mjs:575, :652)
3. Record and compare the test titles and test bodies before and after the split, so the pure-move verification detects replacements, duplicates and changed bodies as well as count changes. (evidence: .plans/20261210-202513-split-bootstrap-project-tests.md:91, :96, :109)

SHOULD FIX:
1. Clarify that the fresh-sessions file will still require ranged reads, or revise the split and size check if whole-file reads are required. (evidence: test/bootstrap-project.test.mjs:4341, :5195; skills/bootstrap-project/templates/core/dot-claude/scripts/big-file-guard.mjs:36)
2. Check the collector wording in each named file separately, so a match in one cannot hide a missing update in the other. (evidence: .plans/20261210-202513-split-bootstrap-project-tests.md:135)
3. Reproduce the historical read ranking and inspect the external big-file log during the run if those claims need confirmation. (evidence: .plans/20261210-202513-split-bootstrap-project-tests.md:24, :30)

ADD THESE EDGE CASES:
- Fail clearly when discovery finds no matching bootstrap test files; do not invoke node --test with an empty file list.
- Verify that a newly added matching file is discovered and that its failure fails the collector gate.

Do not change anything the validation did not flag.
```