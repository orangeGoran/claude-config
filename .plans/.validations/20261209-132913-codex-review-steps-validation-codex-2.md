## Plan validation (codex): 20261209-132913-codex-review-steps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Fallback] A Codex code-review failure can leave a later round with no reviewer. The plan runs Claude only when item 4 *sets* Codex OFF in that round, but item 4 is skipped when Codex is already OFF for the run, including after a missing CLI or quota failure. — [.plans/20261209-132913-codex-review-steps.md:176](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132913-codex-review-steps.md:176), [skill-4-verify/SKILL.md:60](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:60) — Require Claude fallback whenever Codex is OFF or skipped for a round, and cover a persistent OFF state in the planned checks.
- [Safety] The proposed tree mark cannot detect changes to ignored files: `git status --porcelain --untracked-files=all` omits them, including ignored `.vscode` files and `.claude/settings.local.json`. A Codex step could change those files without triggering the promised protected-directory check. — [.plans/20261209-132913-codex-review-steps.md:182](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132913-codex-review-steps.md:182), [.gitignore:13](/Users/gorantubic/Workspace/claude-config/.gitignore:13), [.gitignore:24](/Users/gorantubic/Workspace/claude-config/.gitignore:24) — Specify a before-and-after inventory that includes ignored files in the protected directories, without reading or printing secret contents.
- [Report ownership] The fallback writes its engine line into the test-review report immediately before invoking Claude, whose test-review writes that same report. The line can be overwritten, leaving the run without the promised actual-engine evidence. — [.plans/20261209-132913-codex-review-steps.md:184](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132913-codex-review-steps.md:184), [test-review/SKILL.md:70](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:70) — Record the fallback engine in the verify report after Claude returns, and specify how it reaches the run report.
- [Dashboard rule] The browser test saves settings on a test dashboard but does not require the ownership check before clicking or posting. — [.plans/20261209-132913-codex-review-steps.md:249](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132913-codex-review-steps.md:249), [apps/dashboard/AGENTS.md:15](/Users/gorantubic/Workspace/claude-config/apps/dashboard/AGENTS.md:15) — Add the `/api/state` project-root check before the test makes changes.

### Non-blocking concerns

- [Verification] The Codex review and recovery behavior is checked only through rendered text; the plan explicitly defers behavioral observation until after merge. — [.plans/20261209-132913-codex-review-steps.md:230](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132913-codex-review-steps.md:230) — Add deterministic checks for the fallback and tree-mark decisions where practical. Actual Codex sandbox behavior remains unverified until a real run.
- [Open decision] The sandbox and hook-check placement remain owner questions. — [.plans/20261209-132913-codex-review-steps.md:53](/Users/gorantubic/Workspace/claude-config/.plans/20261209-132913-codex-review-steps.md:53) — Keep dependent implementation steps open until the owner answers.

### Edge cases the plan should address

- Codex becomes OFF for the rest of the run in round 1, but a second review round is needed — round 2 still needs a reviewer.
- Codex creates, modifies or deletes an ignored file under a protected directory — the safety check must detect it.
- Claude overwrites the test-review report during fallback — engine evidence must survive.
- A test dashboard port is occupied by a different dashboard — verify its project roots before changing settings.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261209-132913-codex-review-steps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Require Claude code-review fallback in every round where Codex is OFF or skipped, including when a prior round made it OFF for the rest of the run; add a check for that sequence. (evidence: .plans/20261209-132913-codex-review-steps.md:176; skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:60)
2. Replace or supplement the tree mark with a before-and-after inventory that detects ignored files in .claude/, .vscode/ and .codex/, without reading or printing secret contents; test creation, modification and deletion. (evidence: .plans/20261209-132913-codex-review-steps.md:182; .gitignore:13; .gitignore:24)
3. Record the test-review fallback engine after Claude returns, in evidence that survives Claude writing the test-review report, and specify how it reaches the run report. (evidence: .plans/20261209-132913-codex-review-steps.md:184; skills/bootstrap-project/templates/modules/test-review/dot-claude/skills/test-review/SKILL.md:70)
4. Require the browser test to check that every project root in the test dashboard's /api/state belongs to its own test folder before it clicks or posts. (evidence: .plans/20261209-132913-codex-review-steps.md:249; apps/dashboard/AGENTS.md:15)

SHOULD FIX:
1. Add deterministic checks for fallback and tree-mark decisions where practical, and retain the real Codex run as a separate behavioral verification. (evidence: .plans/20261209-132913-codex-review-steps.md:230)
2. Keep the sandbox and hook-check placement steps dependent on the owner's answers. (evidence: .plans/20261209-132913-codex-review-steps.md:53)

ADD THESE EDGE CASES:
- Codex becomes OFF for the rest of the run in round 1 and round 2 is needed.
- Codex creates, modifies or deletes an ignored file in a protected directory.
- Claude rewrites the test-review report during fallback.
- A test dashboard port belongs to a different dashboard.

Do not change anything the validation did not flag.
```