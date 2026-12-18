## Plan validation (codex): 20261218-140959-test-tmp-outside-repo.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Project rules] The plan says no dashboard restart is needed, but it changes files under `apps/dashboard/features/` — [AGENTS.md:9](/Users/gorantubic/Workspace/claude-config/AGENTS.md:9), [.claude/skills/skill-4-verify/SKILL.md:99](/Users/gorantubic/Workspace/claude-config/.claude/skills/skill-4-verify/SKILL.md:99), [.plans/20261218-140959-test-tmp-outside-repo.md:51](/Users/gorantubic/Workspace/claude-config/.plans/20261218-140959-test-tmp-outside-repo.md:51). The verification rule explicitly requires an after-merge restart item for a run that touches `features/`. Correct the hard-rules conclusion and add `npm run restart` after the change lands in the main checkout; a worktree run should list it under Open items.

- [Pipeline integration] The plan says the run works with either implement engine, but its temp-folder permission change reaches this repository’s active Codex skills only **after** the merge — [.plans/20261218-140959-test-tmp-outside-repo.md:43](/Users/gorantubic/Workspace/claude-config/.plans/20261218-140959-test-tmp-outside-repo.md:43), [.codex/skills/pipeline-test/SKILL.md:52](/Users/gorantubic/Workspace/claude-config/.codex/skills/pipeline-test/SKILL.md:52), [.claude/scripts/auto-pipeline.sh:1151](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:1151). The active skill still restricts outside-worktree writes, while an in-worktree `TMPDIR` makes the new guard refuse the scoped tests. Specify a workable path for this plan’s own run, such as selecting Claude for the affected steps or arranging the authorized skill update before launching, and correct the claim about either engine.

### Non-blocking concerns

- [Timeout] `holdLock()` is described as waiting at most `WAIT_MS`, but the proposed `until()` awaits each tick without a request deadline. A tick that does not answer can exceed that limit — [.plans/20261218-140959-test-tmp-outside-repo.md:45](/Users/gorantubic/Workspace/claude-config/.plans/20261218-140959-test-tmp-outside-repo.md:45), [watcher-helpers.mjs:109](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/watcher/watcher-helpers.mjs:109), [server.mjs:397](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:397). Bound the request or qualify the timeout claim.

### Edge cases the plan should address

- An inherited `TMPDIR` already points inside a project — keeping it unchanged still triggers the guard. Give a clear recovery instruction that identifies a usable temp folder outside a project.
- A tick request stalls instead of returning `ran: false` — the lock wait needs a bounded outcome if it promises a maximum wait.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [ ] Restart after dashboard changes respected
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
Update the plan at .plans/20261218-140959-test-tmp-outside-repo.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Correct the restart conclusion and add `npm run restart` after the change lands in the main checkout. A pipeline run in a worktree must list the restart under Open items. The plan changes files under apps/dashboard/features/. (evidence: AGENTS.md:9; .claude/skills/skill-4-verify/SKILL.md:99; .plans/20261218-140959-test-tmp-outside-repo.md:51)
2. Specify how this plan's own pipeline run can execute its scoped tests under the currently active Codex skill limits, before the post-merge template upgrade. For example, select Claude for the affected steps or arrange an authorized skill update before launch. Correct the claim that the current plan works with either implement engine. (evidence: .plans/20261218-140959-test-tmp-outside-repo.md:43; .codex/skills/pipeline-test/SKILL.md:52; .claude/scripts/auto-pipeline.sh:1151)

SHOULD FIX:
1. Bound a stalled tick request in holdLock(), or qualify the claim that its wait is at most WAIT_MS. (evidence: .plans/20261218-140959-test-tmp-outside-repo.md:45; apps/dashboard/features/watcher/watcher-helpers.mjs:109; apps/dashboard/server.mjs:397)

ADD THESE EDGE CASES:
- An inherited TMPDIR already points inside a project: give a recovery instruction for a usable temp folder outside a project.
- A tick request stalls instead of returning ran: false: make its outcome consistent with the stated timeout.

Do not change anything the validation did not flag.
```