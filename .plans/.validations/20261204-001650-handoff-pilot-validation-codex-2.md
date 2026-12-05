## Plan validation (codex): 20261204-001650-handoff-pilot.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Snapshot] The manifest requires identical report hashes, but the snapshot changes each copied report’s branch before comparing it with the original — [.plans/20261204-001650-handoff-pilot.md:45](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:45), [.plans/20261204-001650-handoff-pilot.md:86](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:86) — a correctly prepared arm fails the fidelity check. Compare the report against an explicitly transformed expected copy, while retaining the original hash for the guard.
- [Integration] The pilot moves ticket evidence after the PR body write, but the existing body requires the evidence comment links and results produced by that step — [skill-5-ship/SKILL.md:4](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:4), [.plans/20261204-001650-handoff-pilot.md:84](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:84) — ticket-bearing runs cannot produce the required final PR body at that point. Define a shared pre-evidence measurement artifact and a subsequent final-body update before the gate and PR submission.
- [Modes] The pilot allows all launch modes, but treats the launcher’s mode as a `--stop-after` value and expects every arm to reach a PR body — [.plans/20261204-001650-handoff-pilot.md:81](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:81), [.plans/20261204-001650-handoff-pilot.md:90](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:90) — verify and commit modes stop before ship, and launcher flags are not the skill’s `verify|commit|pr` values. Restrict eligible pilot runs to PR mode or define an explicit mapping and a valid common endpoint for each mode.
- [Measurement] The plan asks for tokens attributable to individual `Read` and `Bash` outputs, but the cited usage implementation records usage on assistant messages, not on individual tool outputs — [.plans/20261204-001650-handoff-pilot.md:95](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:95), [.claude/scripts/run-usage.mjs](/Users/gorantubic/Workspace/claude-config/.claude/scripts/run-usage.mjs) — the requested exact lookup-token measure cannot be derived by the stated method. Specify a reproducible estimator and its limitations, or report lookup counts and mark token attribution unavailable.
- [Safety] The arm deny rules cover selected GitHub commands and Edit/Write, while the launcher permits Bash and other commands; those rules alone do not prevent writes to the original tree or all network writes — [.plans/20261204-001650-handoff-pilot.md:85](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:85), [auto-pipeline.sh:346](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:346) — the offline and original-state guarantees are not enforced. Specify an effective isolation mechanism covering shell and subprocess writes, or explicitly narrow the guarantee and require a safe stop when isolation cannot be established.
- [Retry] Cleanup removes the arm worktree and branch, but the plan does not preserve a restorable snapshot of the original staged, unstaged, untracked and ignored contents — [.plans/20261204-001650-handoff-pilot.md:86](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:86), [.plans/20261204-001650-handoff-pilot.md:91](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:91) — an attempt cannot reliably restart from the same state. Preserve a verified immutable snapshot and define restoration and attempt-specific artifacts.

### Non-blocking concerns

- [Verification] The Codex preflight command and copied-transcript resume remain unverified — [.plans/20261204-001650-handoff-pilot.md:92](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:92), [.plans/20261204-001650-handoff-pilot.md:138](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:138). Resolve them through the stated dry run before relying on pilot results.
- [Measurement] Reclassifying arm 0’s cold-start cache write as a cache read is a modeled adjustment, not an observed token count — [.plans/20261204-001650-handoff-pilot.md:93](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:93). Preserve observed totals and show the adjustment separately.
- [Verification] Add the changelog validation required by the changelog rules to the verification commands — [changelog.d/AGENTS.md:7](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:7).

### Edge cases the plan should address

- A snapshot fails after creating one arm — partial worktrees and branches need safe, explicit recovery.
- Ignored files with equal counts and sizes but different contents — the proposed skip-list manifest cannot detect the difference.
- A dirty submodule suite mark — the reference marks dirty submodules as always changed, so the copied mark cannot be valid in that case.
- A PR body file left from an earlier attempt — its existence alone must not mark a later attempt complete.
- A pilot pauses long enough for the base or external ticket evidence to change — record the resulting limits on comparison.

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
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261204-001650-handoff-pilot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Compare each copied report against an explicitly transformed expected copy, while retaining the original report hash for the original-state guard. The arm branch changes the report before the proposed hash comparison (evidence: .plans/20261204-001650-handoff-pilot.md:45, .plans/20261204-001650-handoff-pilot.md:86).
2. Define a shared pre-evidence measurement artifact and a subsequent final PR-body update before the gate and submission. The existing ticket-bearing body needs the evidence results and comment links that the pilot moves after the body write (evidence: .plans/20261204-001650-handoff-pilot.md:84, skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md, Steps 4–5).
3. Restrict eligible pilot runs to PR mode, or define the launcher-to-skill mode mapping and a common measurement endpoint for each mode. Verify and commit modes do not reach the PR body (evidence: .plans/20261204-001650-handoff-pilot.md:81, .plans/20261204-001650-handoff-pilot.md:90, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:172).
4. Specify a reproducible estimator and limitations for lookup tokens, or report lookup counts and mark token attribution unavailable. Assistant-message usage does not attribute tokens to individual tool outputs (evidence: .plans/20261204-001650-handoff-pilot.md:95, .claude/scripts/run-usage.mjs).
5. Specify an effective isolation mechanism for offline arms that covers shell and subprocess writes to the original tree and network writes, or narrow the guarantee and require a safe stop when isolation cannot be established (evidence: .plans/20261204-001650-handoff-pilot.md:85, skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:346).
6. Preserve a verified immutable snapshot and define how retries restore it and retain attempt-specific artifacts. Cleanup currently removes the worktree without preserving the dirty state needed for a retry (evidence: .plans/20261204-001650-handoff-pilot.md:86, .plans/20261204-001650-handoff-pilot.md:91).

SHOULD FIX:
1. Resolve the Codex preflight command and copied-transcript resume in the dry run before relying on pilot results (evidence: .plans/20261204-001650-handoff-pilot.md:92, .plans/20261204-001650-handoff-pilot.md:138).
2. Preserve observed arm 0 token totals and show the modeled cold-start adjustment separately (evidence: .plans/20261204-001650-handoff-pilot.md:93).
3. Add the required changelog validation command to verification (evidence: changelog.d/AGENTS.md:7).

ADD THESE EDGE CASES:
- Recover safely when snapshot creation fails after creating only one arm.
- Detect or explicitly disclose equal-count, equal-size changes in skip-list files.
- Handle dirty submodules whose suite marks cannot be valid.
- Reject a PR body left by an earlier attempt as evidence that the current attempt completed.
- Record comparison limits when the base or external ticket evidence changes during a pause.

Do not change anything the validation did not flag.
```