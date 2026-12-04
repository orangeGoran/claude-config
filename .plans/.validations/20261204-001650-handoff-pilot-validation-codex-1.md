## Plan validation (codex): 20261204-001650-handoff-pilot.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Snapshot and wiring] The copies use detached HEADs, but the pipeline preflight requires an `auto/` branch and ship needs a current branch; the plan does not adapt either guard. The snapshot also does not specify how it reproduces the original index, including staged changes. — [plan:62](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:62), [plan:64](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:64), [pipeline skill:75](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:75), [ship skill:27](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:27) — Define isolated pilot branches and faithful index reconstruction, and test staged and unstaged changes.
- [Same-state comparison] Suite marks are stored next to the report, not in the worktree. The snapshot copies only the worktree, while arm B uses a separate report; it does not say to copy the report and marks to each arm’s matching report path. — [plan:64](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:64), [plan:67](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:67), [suite-mark.mjs:66](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:66) — Specify isolated copies of the report, handoff and all relevant suite marks, with the same report basename, and verify that each arm can reuse valid marks.
- [Original guard] The proposed checks compare untracked filenames but not their contents, and omit ignored-file contents. Changes to either can escape `check-original`, despite the claim that it proves the original unchanged. — [plan:64](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:64), [plan:65](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:65) — Define a content and metadata manifest for the copied files, including untracked and ignored files and submodules, and compare it before arm 0.
- [Resume and measurement] The launcher automatically compacts a session after it ends, including a pilot pause. The plan neither suppresses that compaction nor accounts for it before forking or resuming arm 0, so the baseline may already be compacted and the comparison is invalid. — [plan:60](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:60), [auto-pipeline.sh:629](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:629) — Preserve the unmodified paused session, explicitly suppress launcher compaction for the pilot pause, and test the session and measurement boundaries.
- [Offline isolation] The deny list blocks only selected command forms, while ship posts ticket evidence before writing the PR body. The plan does not specify which ship steps to skip or how to prevent other network-write forms; a denial can also stop the arm before its result. — [plan:63](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:63), [ship skill:186](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:186) — Define the offline control flow for every write, including ticket evidence and post-PR phases, and enforce and test the no-write boundary.
- [Measurement] Arm 0 stops at its first push, but offline arms stop after writing the PR body. The normal ship writes that body before pushing, so arm 0 includes extra work and the windows differ. The dry pilot also requests three rows but runs only two arms. — [plan:70](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:70), [plan:90](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:90), [ship skill:194](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:194), [ship skill:372](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:372) — Define the same observable end boundary for all arms and an offline arm-0 dry run; test missing and repeated boundary events.
- [Control flow] Arm B’s second fresh session and arm A’s second compaction have no explicit stop, launch, resume and failure protocol. The existing pipeline says to continue in the same turn until a stop point; merely instructing it to start another session does not provide orchestration. — [plan:66](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:66), [plan:67](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:67), [pipeline skill:38](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:38) — Specify a before-ship stop point, the script-owned transitions for both arms, handoff updates, session IDs and failure handling.
- [Fallback] If transcript relocation fails, the proposed fallback runs arm A in the original worktree after arm 0 shipped. It does not explain how to restore the paused state safely without changing or losing the real run’s committed state, and conflicts with the original guard and sequential comparison. — [plan:100](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:100) — Stop the pilot on relocation failure, or specify an independently validated isolated fallback that preserves the real run.
- [Template and release] The plan lacks Contracts, Reference implementation, Wiring & registration and Breaking changes sections, and its Tests section lacks harness constraints. It also has no changelog step or `no-changelog` justification. — [plan:47](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:47), [plan:76](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:76), [AGENTS.md:63](/Users/gorantubic/Workspace/claude-config/AGENTS.md:63) — Add the required sections and an appropriate release-note step.

### Non-blocking concerns

- [Verification] Transcript relocation and the claimed Codex refusal remain unverified within this read-only review. The dry pilot can establish the former; the failing command and refusal text are needed for the latter. — [plan:99](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:99)
- [Reporting] The plan does not define how findings with different titles or locations are matched across arms, or how incomplete owner judgments affect comparison. — [plan:71](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:71) — Add an owner-reviewed matching and completeness rule.

### Edge cases the plan should address

- A snapshot destination already exists, or an arm is interrupted and retried — avoid overwriting evidence or counting a partial run.
- A copied file is deleted in the original, a submodule is dirty, or staged and unstaged edits affect the same file — preserve and verify the actual state.
- A transcript, usage field, boundary or subagent record is missing — fail or mark the measurement incomplete instead of reporting a false saving.
- The base branch advances between arms, or a review or ship phase blocks — record comparable inputs and exclude or separately report incomplete runs.
- A repo has no sessions in the weighting period, or a baseline token count is zero — define weighting and division behavior.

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
- [ ] "How to verify" commands are real and can fail
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261204-001650-handoff-pilot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define isolated pilot branches compatible with pipeline and ship guards, and reconstruct and test the original Git index, including staged and unstaged edits. (evidence: .plans/20261204-001650-handoff-pilot.md:64; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:75)
2. Copy the report, handoff and suite marks into each arm’s isolated report location with matching basenames; verify that valid marks are reused. (evidence: .plans/20261204-001650-handoff-pilot.md:67; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:66)
3. Define and test a content and metadata manifest covering copied tracked, untracked and ignored files and submodules, so check-original detects changes to their contents. (evidence: .plans/20261204-001650-handoff-pilot.md:64)
4. Suppress the launcher’s automatic compaction at the pilot pause, preserve the original session for arm 0, and test the session and measurement boundaries. (evidence: .plans/20261204-001650-handoff-pilot.md:60; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:629)
5. Specify offline ship control flow for ticket evidence and every other network write, and enforce and test the no-write boundary. (evidence: .plans/20261204-001650-handoff-pilot.md:63; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:186)
6. Use the same observable measurement end boundary for every arm and provide an offline arm-0 dry run; test missing and repeated boundaries. (evidence: .plans/20261204-001650-handoff-pilot.md:70; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:194)
7. Define a before-ship stop point and script-owned session transitions for both pilot arms, including handoff updates, session IDs and failure handling. (evidence: .plans/20261204-001650-handoff-pilot.md:66; skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:38)
8. Stop the pilot if transcript relocation fails, or define an independently validated isolated fallback that preserves the real run. (evidence: .plans/20261204-001650-handoff-pilot.md:100)
9. Add Contracts, Reference implementation, Wiring & registration and Breaking changes sections, test harness constraints, and a changelog step or justified no-changelog outcome. (evidence: .plans/20261204-001650-handoff-pilot.md:47; AGENTS.md:63)

SHOULD FIX:
1. Define owner-reviewed matching of findings across arms and how incomplete judgments affect comparison. (evidence: .plans/20261204-001650-handoff-pilot.md:71)
2. Record the Codex failing command and refusal text before specifying its preflight. (evidence: .plans/20261204-001650-handoff-pilot.md:99)

ADD THESE EDGE CASES:
- Existing snapshot destinations, interrupted arms and retries.
- Deleted files, dirty submodules, and overlapping staged and unstaged edits.
- Missing transcripts, usage fields, boundaries and subagent records.
- Base-branch movement and blocked or incomplete arms.
- Zero baseline tokens or no sessions for a repo in the weighting period.

Do not change anything the validation did not flag.
```