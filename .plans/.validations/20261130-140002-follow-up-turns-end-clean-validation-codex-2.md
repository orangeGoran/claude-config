## Plan validation (codex): 20261130-140002-follow-up-turns-end-clean.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The instruction to change only closed-box lines conflicts with the required PR-body update for changed tests, screens, and ticket evidence — [.plans/20261130-140002-follow-up-turns-end-clean.md:112](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:112), [.plans/20261130-140002-follow-up-turns-end-clean.md:113](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:113), [skill-5-ship/SKILL.md:187](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:187) — the body can retain stale verification and evidence — specify how to update the affected body sections while preserving unrelated lines and existing ticks.
- [Integration] Answer-only turns skip the push-time state check but still edit the PR body — [.plans/20261130-140002-follow-up-turns-end-clean.md:107](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:107), [.plans/20261130-140002-follow-up-turns-end-clean.md:110](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:110) — a turn can edit a merged or closed PR, contrary to the stated stop behavior — require a successful open-state check before an answer-only PR edit and define its failure outcome.
- [Evidence] The plan posts a before/after pair but does not instruct the follow-up to capture the before picture before changing an existing screen — [.plans/20261130-140002-follow-up-turns-end-clean.md:109](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:109), [.plans/20261130-140002-follow-up-turns-end-clean.md:111](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:111) — a new code-review fix may have no valid before evidence — specify when to capture or recover it and what to do when it is unavailable.
- [State and retries] The plan does not define the outcome when a push, ticket post, or PR-body edit fails, or how a retry avoids duplicate ticket comments — [.plans/20261130-140002-follow-up-turns-end-clean.md:110](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:110), [.plans/20261130-140002-follow-up-turns-end-clean.md:113](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:113) — later steps could report a completed turn after a partial failure, or post evidence twice — define stop, reporting, and retry behavior for each side effect.
- [Data safety] The old-data rule treats a schema-history entry or commit as evidence that production has old data, and prohibits a fix-up unless such evidence exists — [.plans/20261130-140002-follow-up-turns-end-clean.md:63](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:63), [.plans/20261130-140002-follow-up-turns-end-clean.md:127](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:127) — history can show that old data *could* exist without proving current production contents; omitting compatibility on that basis can break existing records — distinguish proof of presence, proof of impossibility, and uncertainty, and permit a safe compatibility path while an owner decision is pending.

### Non-blocking concerns

- [Parent plan] The child waits for `20261125-125414`, while the parent lists `20261127-230103` — [.plans/20261130-140002-follow-up-turns-end-clean.md:5](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:5), [.plans/20261127-233245-hands-off-pipeline-parent.md:205](/Users/gorantubic/Workspace/claude-config/.plans/20261127-233245-hands-off-pipeline-parent.md:205) — reconcile the parent’s dependency description with the intended chain.
- [Verification] Render assertions can verify the instruction text but cannot prove that a continued chat obeys it — [.plans/20261130-140002-follow-up-turns-end-clean.md:145](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:145) — retain the stated limitation and check a continued session when available.

### Edge cases the plan should address

- A ticket comment succeeds but the read-back fails: a retry needs to locate the existing comment before posting again.
- The PR merges between the state check and the push or body edit: report the actual result and any side effects already completed.
- A browser test or evidence upload is unavailable: do not report the turn as fully checked or evidence as posted.
- Another actor changes the PR body between its read and edit: preserve the concurrent change where possible and report a conflict when it cannot be reconciled.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-140002-follow-up-turns-end-clean.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how a follow-up updates changed verification, screen, and ticket-evidence sections in the live PR body while preserving unrelated lines and existing ticks. The current “change no other line” instruction conflicts with the required body update. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:112, .plans/20261130-140002-follow-up-turns-end-clean.md:113, skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:187)
2. Require a successful open-state check before an answer-only turn edits the PR body, and define what it reports if the check fails or the PR is closed or merged. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:107, .plans/20261130-140002-follow-up-turns-end-clean.md:110)
3. Specify when the follow-up captures or recovers a before picture for an existing screen, and how it reports an unavailable before picture. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:109, .plans/20261130-140002-follow-up-turns-end-clean.md:111)
4. Define stop, reporting, and retry behavior for failed pushes, ticket posts, and PR-body edits, including how a retry avoids posting duplicate evidence. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:110, .plans/20261130-140002-follow-up-turns-end-clean.md:113)
5. Distinguish evidence that old production data exists, evidence that it cannot exist, and evidence that only shows it could exist. Permit a safe compatibility path while an uncertain case waits for an owner decision. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:63, .plans/20261130-140002-follow-up-turns-end-clean.md:127)

SHOULD FIX:
1. Reconcile the parent plan’s dependency description with the child’s intended dependency chain. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:5, .plans/20261127-233245-hands-off-pipeline-parent.md:205)
2. Retain the render-test limitation and identify a continued-session check when one becomes available. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:145)

ADD THESE EDGE CASES:
- A ticket comment succeeds but its read-back fails; a retry locates it before posting again.
- The PR merges between the state check and the push or body edit; report the actual outcome and completed side effects.
- The browser test or evidence upload is unavailable; do not report it as completed.
- Another actor changes the PR body between its read and edit; preserve or report the concurrent change.

Do not change anything the validation did not flag.
```