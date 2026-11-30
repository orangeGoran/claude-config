## Plan validation (codex): 20261130-130001-conductor-lead-chats.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] Step 4 omits `ownerQuestions` from the server import, although the launch guard and watcher call it — [.plans/20261130-130001-conductor-lead-chats.md:160](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130001-conductor-lead-chats.md:160), [line 165](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130001-conductor-lead-chats.md:165) — the new guard would fail at runtime — add the import and cover the guard in the route test.
- [Integration] The watcher rechecks the remote blob but does not compare the current local plan to the go record — [.plans/20261130-130001-conductor-lead-chats.md:166](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130001-conductor-lead-chats.md:166), [apps/dashboard/server.mjs:2780](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:2780) — a local edit after `dash launch` can leave the checklist saying “changed after dash launch” while the watcher starts the run — bind the final local text and remote blob to the recorded blob, and test a local-only edit.
- [Workflow] The lead intro says to bypass the question queue, but the invoked planning and validation skills explicitly require stopping for owner answers; the plan changes only the rounds hand-off — [.plans/20261130-130001-conductor-lead-chats.md:52](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130001-conductor-lead-chats.md:52), [.claude/skills/skill-1-plan/SKILL.md:40](/Users/gorantubic/Workspace/claude-config/.claude/skills/skill-1-plan/SKILL.md:40), [.claude/skills/skill-auto-validate-plan/SKILL.md:86](/Users/gorantubic/Workspace/claude-config/.claude/skills/skill-auto-validate-plan/SKILL.md:86) — a lead following the skills can stop before it writes the plan or reports an unsafe question — define an explicit, compatible lead-mode hand-off in both skills and their templates, with tests for safe and owner-only decisions.

### Non-blocking concerns

- [Verification] The lane integration depends on plan 100001, which is not yet established in this checkout. Step 0 requires checking its merged implementation before this plan runs — [.plans/20261130-130001-conductor-lead-chats.md:156](/Users/gorantubic/Workspace/claude-config/.plans/20261130-130001-conductor-lead-chats.md:156). The final integration cannot be verified by this read-only review until that base is available.

### Edge cases the plan should address

- A local-only edit after a go record is written — it must hold the launch even when the remote blob is unchanged.
- A lead encounters an owner-only decision during validation — it must record and report the question without silently deciding it or waiting indefinitely.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-130001-conductor-lead-chats.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add ownerQuestions to the server import in Step 4 and retain a route test that exercises the guard. The launch and watcher steps call it. (evidence: .plans/20261130-130001-conductor-lead-chats.md:160, .plans/20261130-130001-conductor-lead-chats.md:165)
2. Require the watcher to bind the final local plan text as well as the remote blob to the go record before launch. Add a test for a local-only edit after dash launch. (evidence: .plans/20261130-130001-conductor-lead-chats.md:166, apps/dashboard/server.mjs:2780)
3. Define an explicit lead-mode question hand-off in skill-1-plan and skill-auto-validate-plan and their templates. Cover safe decisions and owner-only decisions, so the lead can record and report the latter without silently deciding them or stopping before a plan exists. (evidence: .plans/20261130-130001-conductor-lead-chats.md:52, .claude/skills/skill-1-plan/SKILL.md:40, .claude/skills/skill-auto-validate-plan/SKILL.md:86)

SHOULD FIX:
1. Recheck and map the lane integration against plan 100001 after it merges, as Step 0 requires. (evidence: .plans/20261130-130001-conductor-lead-chats.md:156)

ADD THESE EDGE CASES:
- A local-only edit after a go record is written, with the remote blob unchanged.
- An owner-only decision raised during lead-chat validation.

Do not change anything the validation did not flag.
```