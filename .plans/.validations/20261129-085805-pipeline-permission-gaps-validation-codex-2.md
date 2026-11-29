## Plan validation (codex): 20261129-085805-pipeline-permission-gaps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The deny rule for `git grep -O` does not cover the new `git -C <path> grep*` allow rules. For example, `git -C /p grep -O vim x` matches the allow rule but not `Bash(git grep*-O*)`. The planned test checks only the form without `-C`. — [.plans/20261129-085805-pipeline-permission-gaps.md:151](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:151), [.plans/20261129-085805-pipeline-permission-gaps.md:152](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:152) — Add protection and tests for both forms and other program-launching options of the permitted commands.
- [Security] `chatRules()` accepts the entire allow list after checking only entries that begin with `Bash(git push`. A malformed or modified settings file can contain the required exact push rule alongside a broad write rule such as `Bash(*)`; the chat then receives that rule without a prompt. The checks do not establish that the file was written by the template. — [.plans/20261129-085805-pipeline-permission-gaps.md:158](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:158), [auto-pipeline.sh:235](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:235) — Define and validate a trustworthy provenance or a bounded set of transferable rules; test unexpected broad allow rules.
- [Verification] The plan relies on its shell matcher to establish exact push and deny behavior, while acknowledging that it does not prove Claude Code’s matching or argument handling. Its first real check occurs after a “to PR” run has already pushed, and does not check rejected refspecs, force options, or `git -C` pager execution. — [.plans/20261129-085805-pipeline-permission-gaps.md:198](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:198), [.plans/20261129-085805-pipeline-permission-gaps.md:226](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:226) — Add a safe, isolated acceptance check of the actual CLI before relying on these permissions, including negative cases, without pushing to a real remote.

### Non-blocking concerns

- [Parent plan] The parent still specifies four push deny guards, while this plan replaces them with exact allow rules. — [parent plan:175](/Users/gorantubic/Workspace/claude-config/.plans/20261127-233245-hands-off-pipeline-parent.md:175), [.plans/20261129-085805-pipeline-permission-gaps.md:68](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:68) — Reconcile the parent’s scope with the selected design.
- [Integration] The plan explicitly leaves `chatStart()` overlay wiring without a test. A helper test cannot catch a wrong settings path, worktree decision, or argument placement. — [.plans/20261129-085805-pipeline-permission-gaps.md:200](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:200), [server.mjs:3171](/Users/gorantubic/Workspace/claude-config/apps/dashboard/server.mjs:3171) — Add a dashboard test using a run worktree and captured Claude arguments.
- [Not verified] Transcript-derived counts and command shapes cannot be verified within the review’s privacy limits. The sibling-plan changes are also future state until their prerequisite merges. — [.plans/20261129-085805-pipeline-permission-gaps.md:30](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:30), [.plans/20261129-085805-pipeline-permission-gaps.md:37](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:37) — Recheck the merged prerequisite code during implementation; verification of the transcript claims would require an authorized review in the client project.

### Edge cases the plan should address

- A `git -C` read with `-O` or another option that starts a program — the exact-path allow rule can grant more than a read.
- A valid-looking run settings file with an unexpected broad allow rule — the current marker check transfers the whole list.
- Actual CLI parsing of both `--disallowedTools` and `--allowedTools`, including rejected push variants — the local matcher does not establish CLI behavior.
- A missing, stale, or malformed settings file in a real worktree chat — verify that the server falls back to the intended permissions.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085805-pipeline-permission-gaps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Protect and test the git -C <path> grep form against -O and assess the other allowed read commands for options that launch programs or write files. The proposed Bash(git grep*-O*) deny does not match git -C /p grep -O vim x. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:151, .plans/20261129-085805-pipeline-permission-gaps.md:152)
2. Replace the push-marker-only validation of the transferred chat allow list with trustworthy provenance or a bounded validation of transferable rules. Test a valid-looking overlay that also contains Bash(*) or another unexpected broad write rule. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:158, skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:235)
3. Add a safe, isolated acceptance check of actual Claude Code permission matching and argument handling before relying on the new permissions. Include negative tests for refspecs, force options, and git -C pager execution; do not push to a real remote. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:198, .plans/20261129-085805-pipeline-permission-gaps.md:226)

SHOULD FIX:
1. Reconcile the parent plan’s four push deny guards with this plan’s exact-allow design. (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md:175, .plans/20261129-085805-pipeline-permission-gaps.md:68)
2. Add a dashboard integration test that starts a chat in a run worktree and captures the actual Claude argument list. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:200, apps/dashboard/server.mjs:3171)
3. Recheck the prerequisite plans’ merged code during implementation; the named sibling changes are future state in the current checkout. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:30)

ADD THESE EDGE CASES:
- git -C <path> grep -O and other program-launching or file-writing options.
- A valid-looking overlay with an unexpected broad allow rule.
- Actual CLI handling of both permission flags and rejected push variants.
- Missing, stale, or malformed settings in a real worktree chat.

Do not change anything the validation did not flag.
```