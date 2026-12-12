## Plan validation (codex): 20261212-004636-codex-step-protected-paths-move-review.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Protected paths] The proposed matcher silently drops `//…` and `~/…` patterns. `globToRegExp()` returns `null` for both, and the plan filters nulls out; a protected path expressed in either form can therefore be changed without refusal. The renderer passes protected paths into Claude’s deny rules without that filter. — [lane-check.mjs:134](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/lane-check.mjs:134), [render.mjs:737](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/render.mjs:737), [plan:94](/Users/gorantubic/Workspace/claude-config/.plans/20261212-004636-codex-step-protected-paths-move-review.md:94) — Define how these patterns are handled so they cannot silently bypass the check, and add tests for that behavior.
- [Move detection] The gate misses a code split when fewer than 30 lines leave a source file and the destination is new: Git reports a modification and an addition, but neither an `R` nor a `D`, so the plan reports “no move” and skips the checks. — [plan:32](/Users/gorantubic/Workspace/claude-config/.plans/20261212-004636-codex-step-protected-paths-move-review.md:32), [plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261212-004636-codex-step-protected-paths-move-review.md:98) — Broaden the gate to cover small splits and specify how the reviewer identifies the source and destination; test the gate’s behavior.

### Non-blocking concerns

- [Review accuracy] Object spread invokes getters and copies their resulting values as ordinary properties; it does not simply discard their values. The proposed wording can produce false findings when a snapshot is intentional. — [plan:98](/Users/gorantubic/Workspace/claude-config/.plans/20261212-004636-codex-step-protected-paths-move-review.md:98) — Ask reviewers to check whether the loss of accessor behavior changes the required behavior.
- [Coverage] The plan explicitly excludes ignored files outside the fixed folders from the mark, so a matching protected path there is not enforced by the check. — [plan:30](/Users/gorantubic/Workspace/claude-config/.plans/20261212-004636-codex-step-protected-paths-move-review.md:30) — Keep this limitation visible in the contract and upgrade guidance.

### Edge cases the plan should address

- A small extraction into a new tracked or untracked file — the move review currently does not run.
- A protected glob in an absolute or home-relative form — the proposed conversion discards it.
- A spread whose snapshot is intentional — the review should distinguish it from a lost live accessor.

### Checklist

- [x] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261212-004636-codex-step-protected-paths-move-review.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define and test fail-safe handling for protected patterns beginning with // or ~/: globToRegExp returns null for them, while the renderer passes protected paths into Claude deny rules. Do not silently drop a protected pattern. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/lane-check.mjs:134; skills/bootstrap-project/scripts/render.mjs:737; .plans/20261212-004636-codex-step-protected-paths-move-review.md:94)
2. Broaden the move gate to catch a small extraction into a new tracked or untracked file, specify how the source and destination are identified, and test that case. The current 30-line threshold skips the review for such splits. (evidence: .plans/20261212-004636-codex-step-protected-paths-move-review.md:32; .plans/20261212-004636-codex-step-protected-paths-move-review.md:98)

SHOULD FIX:
1. Describe object spread accurately: getters are invoked and their values copied into ordinary properties; ask whether losing accessor behavior changes the required behavior. (evidence: .plans/20261212-004636-codex-step-protected-paths-move-review.md:98)
2. Keep the exclusion of ignored protected files visible in the contract and upgrade guidance. (evidence: .plans/20261212-004636-codex-step-protected-paths-move-review.md:30)

ADD THESE EDGE CASES:
- A small extraction into a new tracked or untracked file.
- A protected glob in an absolute or home-relative form.
- A spread whose snapshot of an accessor is intentional.

Do not change anything the validation did not flag.
```