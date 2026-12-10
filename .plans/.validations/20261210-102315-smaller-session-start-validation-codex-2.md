## Plan validation (codex): 20261210-102315-smaller-session-start.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Measurement] The `--start` specification treats every `system`/`init` line as a main session, but the launcher also starts a separate `claude -p` process for compaction. The existing parser explicitly identifies and excludes compaction segments — [auto-pipeline.sh:707](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:707), [run-usage.mjs:113](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs:113), [plan:160](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102315-smaller-session-start.md:160). Counting compaction as a session can add a false row and distort the average used for the before-and-after comparison. Specify how to exclude compaction streams and add a fixture with a compaction between main sessions.
- [Project rules] The plan adds a changelog entry but omits the required changelog validation command — [changelog.d/AGENTS.md:7](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:7), [plan:165](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102315-smaller-session-start.md:165). Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to verification; it has a headless allow rule.

### Non-blocking concerns

- [Tests] The proposed “No text lost” test checks selected anchors, not every line as its description claims, and its suggested `origin/main` baseline can change after the plan merges — [plan:173](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102315-smaller-session-start.md:173). Use a stable baseline and describe the actual coverage, or compare the full preserved text.
- [Verification] The plan correctly identifies that static tests cannot establish whether Claude Code honors the lean settings — [plan:193](/Users/gorantubic/Workspace/claude-config/.plans/20261210-102315-smaller-session-start.md:193). The after-merge measurement remains necessary; it was not verified in this read-only review.

### Edge cases the plan should address

- A compaction stream between two main sessions, including one without a result line — it must not become a measured session or change the association of the next assistant turn.
- A main session whose first assistant line has no usage — define whether to report unavailable or use a later line, and exclude unavailable values from the average.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-102315-smaller-session-start.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify that run-usage --start excludes compaction streams when identifying main sessions, and add a fixture with a compaction between main sessions. The launcher starts a separate Claude process for compaction, and the parser already identifies compaction segments. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:707; skills/bootstrap-project/templates/core/dot-claude/scripts/run-usage.mjs:113; .plans/20261210-102315-smaller-session-start.md:160)
2. Add `node .claude/scripts/changelog-validate.mjs --base origin/main` to How to verify for the new changelog entry. (evidence: changelog.d/AGENTS.md:7; .plans/20261210-102315-smaller-session-start.md:165)

SHOULD FIX:
1. Give the text-preservation test a stable baseline and either compare the full preserved text or describe its anchor-based coverage accurately. (evidence: .plans/20261210-102315-smaller-session-start.md:173)

ADD THESE EDGE CASES:
- A compaction stream between main sessions, including one without a result line, must not become a measured session or misassociate the next assistant turn.
- Define the result and average when a main session's first assistant line has no usage.

Do not change anything the validation did not flag.
```