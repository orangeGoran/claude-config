## Plan validation (codex): 20261207-093511-unit-suite-reruns.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The Final run’s fix round can change code after lint and type checking, but it only repeats the full suite. Ship runs the type check and lint before the full suite; Finish can also enter the fix round after its checks. The resulting tree could be pushed without current lint or type-check evidence, and a Finish fix has no specified commit step. — [.plans/20261207-093511-unit-suite-reruns.md:176](/Users/gorantubic/Workspace/claude-config/.plans/20261207-093511-unit-suite-reruns.md:176), [skill-5-ship/SKILL.md:144](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:144), [skill-6-finish/SKILL.md:128](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:128) — Specify how each caller rechecks and commits a fix before continuing, with tests for Ship and Finish.
- [Correctness] The scoped and flaky gates combine all selected paths into one “Test (one file)” invocation merely because its placeholder is last. The Commands table describes a command for **one** file; it does not promise that the runner accepts or executes multiple file arguments. A command that ignores extra arguments could leave selected tests unrun while the gate reports success. — [.plans/20261207-093511-unit-suite-reruns.md:171](/Users/gorantubic/Workspace/claude-config/.plans/20261207-093511-unit-suite-reruns.md:171), [render.mjs:410](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/render.mjs:410) — Invoke the configured command once per file unless a separate, explicit contract guarantees multi-file support; cover both gates in tests.

### Non-blocking concerns

- [Verification] The plan’s single-run outcome depends on model-followed instructions. The planned first upgraded run is a useful check, but its result cannot be verified by reading this repository. — [.plans/20261207-093511-unit-suite-reruns.md:195](/Users/gorantubic/Workspace/claude-config/.plans/20261207-093511-unit-suite-reruns.md:195) — Keep that check open until the run provides the stated Timeline evidence.

### Edge cases the plan should address

- A Final-run fix changes a file after Ship’s lint and type check, or after Finish has committed its earlier fixes — the pushed commit must contain the fix and have fresh applicable checks.
- A configured single-file test command accepts only one path or ignores additional paths — every selected and flaky file must run.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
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
Update the plan at .plans/20261207-093511-unit-suite-reruns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how a Final-run fix in each caller gets fresh applicable lint, type-check and test evidence, and how Ship and Finish commit the fix before a push. Add tests for these paths. The current fix round repeats only the Final run, while Ship runs lint and type check before it and Finish pushes committed work (evidence: .plans/20261207-093511-unit-suite-reruns.md:176; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:144; skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:128).
2. Run “Test (one file)” once per selected file in both the scoped gate and flaky rerun unless an explicit contract guarantees that the command executes multiple paths. Add tests covering a single-file-only command (evidence: .plans/20261207-093511-unit-suite-reruns.md:171; skills/bootstrap-project/scripts/render.mjs:410).

SHOULD FIX:
1. Keep the first upgraded run check open until its Timeline provides the stated evidence; the real model-followed workflow cannot be established by the rendered-text tests alone (evidence: .plans/20261207-093511-unit-suite-reruns.md:195).

ADD THESE EDGE CASES:
- A Final-run fix changes code after Ship’s checks or after Finish’s earlier commit.
- A single-file test command ignores or rejects additional file arguments.

Do not change anything the validation did not flag.
```