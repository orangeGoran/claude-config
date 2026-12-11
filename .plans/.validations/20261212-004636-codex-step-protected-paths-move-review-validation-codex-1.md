## Plan validation (codex): 20261212-004636-codex-step-protected-paths-move-review.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration] The move gate examines only `<base>...HEAD`, but pipeline changes are normally uncommitted at verify time, and new files can be untracked. It can therefore report “no move” and skip the requested review for the very changes being reviewed — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:39`, `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md:14`, `.plans/20261212-004636-codex-step-protected-paths-move-review.md:92` — define the gate over committed, staged, unstaged and untracked changes, and use that same scope for both review prompts.
- [Correctness] The move prompt says every re-export of an `export let` retains its first value and directs the reviewer to replace it with a getter. ES module re-exports preserve live bindings, so this instruction can cause valid code to be flagged and changed incorrectly — `.plans/20261212-004636-codex-step-protected-paths-move-review.md:92` — distinguish a live re-export from a copied or snapshotted value, and update the test-review examples and checklist to match.
- [Edge case] The proposed `answers.rules?.protectedPaths` access throws when valid JSON contains `null`. The plan promises that a missing list gives no patterns and reserves the bad-JSON failure for invalid JSON — `.plans/20261212-004636-codex-step-protected-paths-move-review.md:88`; the reference explicitly handles a null or non-object root in `skills/bootstrap-project/templates/core/dot-claude/scripts/lane-check.mjs:149` — handle a null or non-object root explicitly and add a test.

### Non-blocking concerns

- [Documentation] The proposed contracts and dashboard sentences say the check refuses protected paths without mentioning the accepted exception for gitignored files outside the fixed folders — `.plans/20261212-004636-codex-step-protected-paths-move-review.md:29`, `.plans/20261212-004636-codex-step-protected-paths-move-review.md:96` — state that limitation where the behavior is described.

### Edge cases the plan should address

- A move composed of an unstaged deletion and an untracked new file, and a staged rename — both must reach the move review.
- A valid live re-export and a copied value — the review must distinguish them.
- A `bootstrap.json` containing `null` or another non-object JSON value — the check needs a defined outcome.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261212-004636-codex-step-protected-paths-move-review.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define the move gate over committed, staged, unstaged and untracked changes, and use that scope for both review prompts. The pipeline reviews uncommitted work, but the proposed <base>...HEAD commands omit it. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:39; skills/bootstrap-project/templates/modules/codex/dot-codex/skills/validate-implementation/SKILL.md:14; .plans/20261212-004636-codex-step-protected-paths-move-review.md:92)
2. Distinguish live ES module re-exports from copied or snapshotted values. Remove the instruction that all re-exports retain the first value, and align the prompt, checklist and test-review examples. (evidence: .plans/20261212-004636-codex-step-protected-paths-move-review.md:92)
3. Define and test protectedPatterns behavior for a null or non-object JSON root so valid JSON does not accidentally throw when reading rules. (evidence: .plans/20261212-004636-codex-step-protected-paths-move-review.md:88; skills/bootstrap-project/templates/core/dot-claude/scripts/lane-check.mjs:149)

SHOULD FIX:
1. State in the contracts and dashboard documentation that gitignored files outside the fixed protected folders are not detected by this check. (evidence: .plans/20261212-004636-codex-step-protected-paths-move-review.md:29; .plans/20261212-004636-codex-step-protected-paths-move-review.md:96)

ADD THESE EDGE CASES:
- An unstaged deletion with an untracked new file, and a staged rename, reach the move review.
- A live re-export remains live, while a copied value can become stale.
- bootstrap.json contains null or another non-object JSON value.

Do not change anything the validation did not flag.
```