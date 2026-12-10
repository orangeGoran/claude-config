## Plan validation (codex): 20261210-102505-compaction-defects.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The new `sheet` command permits `--out` to be the run report itself. It would rename the sheet over the report, then write the saved report text back with a Timeline line, losing the new sheet. The plan requires any `.md` path and does not exclude the report — [.plans/20261210-102505-compaction-defects.md:150](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:150), [run-report.mjs:729](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:729) — Reject an output or temp path that resolves to the report, before either file changes, and test that the report and sheet remain intact.
- [Breaking change] The plan promises to retain any existing `.md` output path, but the shared argument parser rejects quotes, backticks, `$`, and `|` in every option value. The proposed `sheet` command therefore rejects paths the Write tool could previously use — [.plans/20261210-102505-compaction-defects.md:150](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:150), [run-report.mjs:661](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:661) — Preserve the existing path contract safely for `sheet`, including shell-safe invocation, and add tests for those characters.

### Non-blocking concerns

- [Verification] The cited external run and Claude Code’s live hook behavior were not verified in this read-only review. The plan identifies a post-upgrade run and a real denied edit as the checks for hook behavior — [.plans/20261210-102505-compaction-defects.md:201](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:201).

### Edge cases the plan should address

- A sheet output or temporary path aliases the report through a relative path or symlinked parent — compare resolved paths before writing.
- Output paths contain parser-special characters — confirm the command receives and preserves the exact path.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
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
Update the plan at .plans/20261210-102505-compaction-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Reject a sheet output or temp path that resolves to the run report before either file changes. Add a test that verifies the report and sheet remain intact, including path aliases. The proposed rename can otherwise replace the report and the subsequent Timeline write can replace the sheet (evidence: .plans/20261210-102505-compaction-defects.md:150; skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:729).
2. Preserve the existing decision-sheet output path contract safely, including paths containing quotes, backticks, $, and |, and specify shell-safe invocation and tests. The shared parser currently rejects these characters in option values (evidence: .plans/20261210-102505-compaction-defects.md:150; skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:661).

SHOULD FIX:
1. Keep the external run diagnosis marked as not independently verified until its report and log can be checked; retain the post-upgrade checks for live hook behavior (evidence: .plans/20261210-102505-compaction-defects.md:201).

ADD THESE EDGE CASES:
- Sheet output or temp paths alias the report through relative paths or symlinked parent directories.
- Output paths contain characters rejected by the current argument parser.

Do not change anything the validation did not flag.
```