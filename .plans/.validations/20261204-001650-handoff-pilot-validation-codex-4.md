## Plan validation (codex): 20261204-001650-handoff-pilot.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Snapshot] The snapshot step unconditionally applies both patches for every repository and submodule, but either patch can be empty in a normal paused run — [.plans/20261204-001650-handoff-pilot.md:95](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:95) — `git apply` rejects an empty patch, so a clean index or clean submodule can prevent the pilot from starting — skip empty patches and test clean, staged-only and unstaged-only states.
- [Isolation] The plan copies skip-list folders with `verbatimSymlinks: true` while expecting their symlinks to point inside the attempt — [.plans/20261204-001650-handoff-pilot.md:45](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:45), [.plans/20261204-001650-handoff-pilot.md:119](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:119) — an absolute symlink into the original worktree retains that target, so an arm can read or write the original through it; the manifest records only count and size for these folders — define how to detect and safely handle links that resolve outside the attempt, and test absolute as well as relative links.

### Non-blocking concerns

- [Verification] Copied-transcript resume and the specified Codex access remain unverified; the plan correctly makes the dry run a gate — [.plans/20261204-001650-handoff-pilot.md:146](/Users/gorantubic/Workspace/claude-config/.plans/20261204-001650-handoff-pilot.md:146) — retain the stop conditions if either check fails.

### Edge cases the plan should address

- A repository or submodule has no staged patch, no unstaged patch, or neither — snapshot construction must still succeed.
- A skip-list symlink is absolute, escapes the worktree, is dangling, or points to another skip-list folder — preserve isolation without silently changing the tested state.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261204-001650-handoff-pilot.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Skip application of empty staged and unstaged patches for the repository and each submodule, and add tests for clean, staged-only and unstaged-only states. Git apply rejects an empty patch. (evidence: .plans/20261204-001650-handoff-pilot.md:95)
2. Define how snapshot construction detects and safely handles skip-list symlinks that resolve outside an attempt. Verbatim copies retain absolute targets, which can point into the original worktree; count-and-size checks do not protect it. Add tests for absolute and relative links. (evidence: .plans/20261204-001650-handoff-pilot.md:45, .plans/20261204-001650-handoff-pilot.md:119)

SHOULD FIX:
1. Keep the dry-run stop conditions for copied-transcript resume and Codex access: neither is verified by the plan review. (evidence: .plans/20261204-001650-handoff-pilot.md:146)

ADD THESE EDGE CASES:
- A repository or submodule has no staged patch, no unstaged patch, or neither.
- A skip-list symlink is absolute, escapes the worktree, is dangling, or points to another skip-list folder.

Do not change anything the validation did not flag.
```