## Plan validation (codex): 20261210-142534-fast-run.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Permissions] The verification command `bash -n skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh` has no matching headless allow rule. The listed settings and fixed run rules allow other Bash commands, but not `bash -n` — [.plans/20261210-142534-fast-run.md:185](/Users/gorantubic/Workspace/claude-config/.plans/20261210-142534-fast-run.md:185), [.claude/settings.json:24](/Users/gorantubic/Workspace/claude-config/.claude/settings.json:24), [.claude/scripts/auto-pipeline.sh:325](/Users/gorantubic/Workspace/claude-config/.claude/scripts/auto-pipeline.sh:325) — the unattended run can stop as BLOCKED. Add an appropriate allow rule or use an authorized verification command.
- [Resume] The resume instruction requires completion lines for all four items, but the guard item has no `fast: <item> done` line; only implement, checks and review have those markers — [.plans/20261210-142534-fast-run.md:123](/Users/gorantubic/Workspace/claude-config/.plans/20261210-142534-fast-run.md:123), [.plans/20261210-142534-fast-run.md:129](/Users/gorantubic/Workspace/claude-config/.plans/20261210-142534-fast-run.md:129) — a resumed run cannot reliably reach the end of the mode. Define a durable guard completion marker or specify resume using the three existing markers and the guard result, and test the interrupted paths.
- [Guard coverage] The last guard runs only when the review changes a file, but the checks and browser-test fixes can also change files after the first guard — [.plans/20261210-142534-fast-run.md:125](/Users/gorantubic/Workspace/claude-config/.plans/20261210-142534-fast-run.md:125), [.plans/20261210-142534-fast-run.md:126](/Users/gorantubic/Workspace/claude-config/.plans/20261210-142534-fast-run.md:126) — a fix can add a risky path or exceed a lane limit and still ship through the fast run. Run the guard after all changes made during checks and review, including when review itself makes no changes, and fall back on failure.

### Non-blocking concerns

- [Verification] The planned tests inspect launcher text and helper functions, so they do not prove an actual launch, resume or guard fallback follows the intended control flow — [.plans/20261210-142534-fast-run.md:155](/Users/gorantubic/Workspace/claude-config/.plans/20261210-142534-fast-run.md:155), [.plans/20261210-142534-fast-run.md:168](/Users/gorantubic/Workspace/claude-config/.plans/20261210-142534-fast-run.md:168). Add behavioral coverage with a controlled local fixture where practical. The real-run behavior remains not verified by this read-only review.

### Edge cases the plan should address

- A run interrupted immediately before or after a guard result — resume must neither skip an unchecked diff nor repeat completed work incorrectly.
- A scoped-test or browser fix adds a risky file while review makes no edit — the final guard must trigger fallback.
- A Final run fix changes the diff after review — define whether and where the guard runs again before the mode completes; the existing Final run permits fixes. [unit-suite.md:23](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:23)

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261210-142534-fast-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add an appropriate headless allow rule for the `bash -n` verification command, or replace it with an authorized command that verifies the same syntax. (evidence: .plans/20261210-142534-fast-run.md:185, .claude/settings.json:24, .claude/scripts/auto-pipeline.sh:325)
2. Define durable resume behavior for the guard: the plan requires completion lines for four items but specifies only implement, checks and review markers. Add tests for interruption before and after the guard. (evidence: .plans/20261210-142534-fast-run.md:123, .plans/20261210-142534-fast-run.md:129)
3. Run the guard after changes from checks and browser fixes as well as review fixes, including when review makes no change, and fall back when it fails. (evidence: .plans/20261210-142534-fast-run.md:125, .plans/20261210-142534-fast-run.md:126)

SHOULD FIX:
1. Add behavioral coverage of launch, resume and guard fallback with a controlled local fixture where practical; the present tests inspect text and helpers. (evidence: .plans/20261210-142534-fast-run.md:155, .plans/20261210-142534-fast-run.md:168)

ADD THESE EDGE CASES:
- Interruption immediately before or after a guard result.
- A scoped-test or browser fix adds a risky file and review makes no edit.
- A Final run fix changes the diff after review; define when the guard runs again. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/unit-suite.md:23)

Do not change anything the validation did not flag.
```