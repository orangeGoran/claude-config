## Plan validation (codex): 20261212-211909-sprint-engines.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Launch integration] Resume reads only `<plansDir>/<slug>.md` and falls back to the global engines when it is missing. A resumable run uses its existing worktree, and the pipeline can move its plan to `.plans/done/` before the run finishes — [.plans/20261212-211909-sprint-engines.md:118](/Users/gorantubic/Workspace/claude-config/.plans/20261212-211909-sprint-engines.md:118), [.claude/scripts/auto-pipeline.sh:20](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:20), [.claude/scripts/auto-pipeline.sh:22](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:22) — a resume after the main-checkout plan has moved or disappeared can silently use the wrong engines. Define how resume finds the run’s plan in its worktree, including the `done/` location, and test that case.

### Non-blocking concerns

- [Page interaction] The page test checks generated markup but does not exercise the change handler, a failed POST, or a redraw while the POST is pending — [.plans/20261212-211909-sprint-engines.md:122](/Users/gorantubic/Workspace/claude-config/.plans/20261212-211909-sprint-engines.md:122), [panel.js:113](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/checklist/panel.js:113) — add interaction coverage for saving, errors, and a state tick during a pending save.
- [Verification] The claim about the 11 open pipeline tickets was not verified: the review’s read-only limits do not permit the authenticated GitHub request needed to establish the current issue list — [.plans/20261212-211909-sprint-engines.md:19](/Users/gorantubic/Workspace/claude-config/.plans/20261212-211909-sprint-engines.md:19). A permitted issue-list read would establish it.

### Edge cases the plan should address

- A resume after the plan moved to `done/` in its worktree or is absent from the main checkout — the sprint override must still reach the launcher.
- A state tick or another engine change while a save is pending, and a network failure — the displayed pick and error should reflect the saved result.
- Duplicate `Engines` header lines — the parser currently takes the first header occurrence, while removing only that line could expose a second value ([sprints.mjs:149](/Users/gorantubic/Workspace/claude-config/apps/dashboard/features/sprints/sprints.mjs:149)).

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-211909-sprint-engines.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how resume finds the run’s plan in its existing worktree, including when it is in .plans/done/ or absent from the main checkout, so the sprint engine override still reaches the launcher. Add a test for that resume case. (evidence: .plans/20261212-211909-sprint-engines.md:118; .claude/scripts/auto-pipeline.sh:20; .claude/scripts/auto-pipeline.sh:22)

SHOULD FIX:
1. Add page interaction coverage for a successful save, a failed POST, and a state tick while a save is pending. (evidence: .plans/20261212-211909-sprint-engines.md:122; apps/dashboard/features/checklist/panel.js:113)
2. Verify the claim about the open from-pipeline tickets with a permitted issue-list read, or qualify the claim. (evidence: .plans/20261212-211909-sprint-engines.md:19)

ADD THESE EDGE CASES:
- Resume after the plan moved to done/ in its worktree or is absent from the main checkout.
- A state tick or another engine change while a save is pending, and a network failure.
- Duplicate Engines header lines: removing the first must not silently expose a second value. (evidence: apps/dashboard/features/sprints/sprints.mjs:149)

Do not change anything the validation did not flag.
```