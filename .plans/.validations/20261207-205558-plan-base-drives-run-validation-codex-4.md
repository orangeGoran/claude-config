## Plan validation (codex): 20261207-205558-plan-base-drives-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Review scope] The plan does not establish that Claude’s `/code-review` receives the sprint base. Its harness note says the changed-file list is given to the reviewer, but the current invocation passes only `high --fix`. If the skill cannot take a base, the plan permits the run to continue with an open item, although the goal requires the review to use the run base. — [skill-4-verify/SKILL.md:61](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:61), [plan:143](/Users/gorantubic/Workspace/claude-config/.plans/20261207-205558-plan-base-drives-run.md:143) — A sprint run can review the wrong diff. Specify and verify how the base reaches both Claude review invocations; if that cannot be guaranteed, make the run stop or use a reviewer whose base can be set.

### Non-blocking concerns

- [Parsing] The proposed parser emits an empty line for an empty `Base:` value and no output for a missing line. Ordinary Bash command substitution strips trailing newlines, so those cases can become indistinguishable. — [plan:89](/Users/gorantubic/Workspace/claude-config/.plans/20261207-205558-plan-base-drives-run.md:89) — Specify a presence marker or another representation that preserves the distinction, and retain the proposed negative test.

### Edge cases the plan should address

- A sprint run with Claude review as the only reviewer, including the Codex-off fallback — its review must use the sprint base.
- An empty `Base:` line read through the launcher’s actual parsing path — it must be refused rather than treated as a missing line.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261207-205558-plan-base-drives-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify and verify how the run base reaches both Claude /code-review invocations. If the installed skill cannot accept or reliably use that base, stop the run or use a reviewer whose base can be set; do not continue with only an open item. The current invocation passes only "high --fix", so the plan's claim that it receives the changed-file list is not established. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:61, .plans/20261207-205558-plan-base-drives-run.md:143)

SHOULD FIX:
1. Specify a parser representation that preserves the difference between a missing Base line and an empty Base value through Bash command substitution, which removes trailing newlines. (evidence: .plans/20261207-205558-plan-base-drives-run.md:89)

ADD THESE EDGE CASES:
- A sprint run with Claude as the only reviewer, including the Codex-off fallback, must review against the sprint base.
- An empty Base line through the launcher's actual parsing path must be refused.

Do not change anything the validation did not flag.
```