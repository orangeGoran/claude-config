## Plan validation (codex): 20261203-150721-remove-pr-feedback-module.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The interactive upgrade checks only retired orphan rows, but `plan()` omits a dangling symlink because `existsSync()` returns false. The interactive flow can therefore miss the retired path and cannot report the symlink as promised — `skills/bootstrap-project/scripts/render.mjs:1236`; `.plans/20261203-150721-remove-pr-feedback-module.md:132` — Add an independent retired-path check to the interactive flow, including dangling symlinks, and test it.
- [Tests] The symlinked-parent test expects “nothing to upgrade” after replacing `.claude/skills` with a symlink. Git stores the symlink rather than the tracked files beneath that directory, so the fresh worktree has missing rendered skill files and the run has upgrade work — `.plans/20261203-150721-remove-pr-feedback-module.md:164`; `skills/bootstrap-project/scripts/upgrade-run.mjs:761` — Test the absent retired path and symlink guard with a fixture that does not remove other tracked rendered files, or test the helper directly.

### Non-blocking concerns

- [Verification] The claim that all six registered projects had the module enabled was not verified. Proving it requires reading each registered project’s bootstrap answers; the planned fleet wave will establish the state at upgrade time — `.plans/20261203-150721-remove-pr-feedback-module.md:39`.
- [Verification] The proposed untracked-file fallback has no run test — `.plans/20261203-150721-remove-pr-feedback-module.md:160` — Consider testing the deletion operation in isolation, including an untracked retired file.

### Edge cases the plan should address

- A dangling symlink at the retired path during an interactive upgrade — the renderer omits its orphan row.
- A retired file that is untracked during an interactive upgrade — the handoff should not prescribe a `git add` path that Git cannot stage after deletion.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail
- [x] Release note step present

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-150721-remove-pr-feedback-module.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add an independent retired-path check to the interactive upgrade, including a dangling symlink at the retired path, and add a test. The renderer omits an orphan row when existsSync() is false, so the interactive flow cannot rely on that row to detect a dangling symlink. (evidence: skills/bootstrap-project/scripts/render.mjs:1236; .plans/20261203-150721-remove-pr-feedback-module.md:132)
2. Replace the symlinked-parent run-test fixture or test the helper directly. Replacing the tracked .claude/skills directory with a symlink removes its tracked rendered files from the fresh worktree, so the run has upgrade work and cannot be expected to say “nothing to upgrade.” (evidence: .plans/20261203-150721-remove-pr-feedback-module.md:164; skills/bootstrap-project/scripts/upgrade-run.mjs:761)

SHOULD FIX:
1. Mark the six-project module-state claim as unverified by this review and retain the fleet wave as the check of each project's state at upgrade time. (evidence: .plans/20261203-150721-remove-pr-feedback-module.md:39)
2. Consider an isolated test of the untracked retired-file deletion fallback. (evidence: .plans/20261203-150721-remove-pr-feedback-module.md:160)

ADD THESE EDGE CASES:
- A dangling symlink at the retired path during an interactive upgrade.
- An untracked retired file during an interactive upgrade: do not hand off a git add path that cannot be staged after deletion.

Do not change anything the validation did not flag.
```