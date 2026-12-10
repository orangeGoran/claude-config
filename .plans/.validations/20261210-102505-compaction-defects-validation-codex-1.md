## Plan validation (codex): 20261210-102505-compaction-defects.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Launcher] The proposed first read of `cuts_before` uses an unset local under `set -u` — [plan:153](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:153), [auto-pipeline.sh:824](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:824), [template auto-pipeline.sh:40](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:40) — the launcher can exit before starting its first session. Initialize it to an empty string and test a complete first-session launch.
- [Launcher] The proposed `grep -f` comparison treats the snapshot as a set, so a newly added cut identical to an existing line is discarded. Also, a missing snapshot makes `grep` fail and print nothing, contrary to the specified fallback — [plan:152](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:152), [plan:184](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:184) — a valid cut can be missed and the suite or next session skipped. Compare line counts as a multiset and explicitly handle a missing snapshot.
- [Verification permissions] `bash -n` has no matching headless allow rule — [plan:217](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:217), [settings.json:45](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:45), [auto-pipeline.sh:71](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:71) — the run can block at verification. Use an already allowed check that covers the syntax, or add the appropriate command and allow rule under the project’s command rules.
- [Breaking change] The existing decision-sheet skill accepts an explicit `--out <path>`, but the proposed command restricts output to two folders without listing or handling that change — [decision-sheet/SKILL.md:27](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:27), [plan:149](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:149) — existing interactive calls with other output paths will fail. Preserve the supported output contract or explicitly resolve the restriction and update callers and tests.

### Non-blocking concerns

- [Recovery] The rename and report update are separate operations: a failure after the rename leaves the new sheet in place without its `written` line, while the temp file is gone — [plan:149](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:149). Specify and test recovery from that partial success; do not state that every exit 2 leaves the output unchanged.
- [Verification] The plan’s claimed real-world guard check is absent from its listed Open points — [plan:157](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:157), [plan:198](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102505-compaction-defects.md:198). Add it or correct the harness statement.
- [Evidence] The external web run and Claude Code’s actual hook behavior were not verified in this read-only repository review. The named run artifacts and a real hook invocation would be needed to verify those claims.

### Edge cases the plan should address

- Two identical cut lines in the same timestamp second — the snapshot must distinguish an added occurrence.
- A missing snapshot file — the implementation must match its documented fallback.
- Report update failure after a successful sheet rename — a retry must produce a valid freshness record without losing the sheet.
- An explicit decision-sheet output path outside the two proposed folders — existing interactive use must have a defined outcome.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-102505-compaction-defects.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Initialize cuts_before before its first read under set -u, and add a complete first-session launch test. (evidence: .plans/20261210-102505-compaction-defects.md:153; .claude/scripts/auto-pipeline.sh:824; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:40)
2. Compare cut-line occurrences as a multiset and explicitly handle a missing snapshot; test both duplicate lines and the missing-file fallback. (evidence: .plans/20261210-102505-compaction-defects.md:152,184)
3. Replace the unallowed bash -n verification with an allowed syntax check, or add the command and its headless allow rule under the project command rules. (evidence: .plans/20261210-102505-compaction-defects.md:217; .claude/settings.json:45; .claude/scripts/auto-pipeline.sh:71)
4. Preserve explicit decision-sheet output paths, or resolve and document the proposed restriction as a breaking change and update callers and tests. (evidence: skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:27; .plans/20261210-102505-compaction-defects.md:149)

SHOULD FIX:
1. Specify and test recovery when the sheet rename succeeds but writing the report fails; correct the claim that exit 2 always leaves the output unchanged. (evidence: .plans/20261210-102505-compaction-defects.md:149)
2. Add the real guard-denial check to the Open points or correct the harness statement. (evidence: .plans/20261210-102505-compaction-defects.md:157,198)

ADD THESE EDGE CASES:
- Two identical cut lines in the same timestamp second.
- A missing snapshot file.
- A report update failure after a successful sheet rename.
- An explicit decision-sheet output path outside the two proposed folders.

Do not change anything the validation did not flag.
```