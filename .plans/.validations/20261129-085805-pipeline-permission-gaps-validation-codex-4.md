## Plan validation (codex): 20261129-085805-pipeline-permission-gaps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The proposed history rules expose stashed work in the main checkout and sibling repos. `Bash(git -C <path> log*)` permits `git -C <path> log -p --all` and `git -C <path> log -p --reflog`; neither contains the literal `stash` targeted by the proposed deny rule. This breaks the plan’s stated boundary that those rules expose committed history only. — [.plans/20261129-085805-pipeline-permission-gaps.md:68](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:68), [.plans/20261129-085805-pipeline-permission-gaps.md:158](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:158), [.plans/20261129-085805-pipeline-permission-gaps.md:159](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:159) — Narrow the allowed history commands or otherwise enforce the intended boundary, and test indirect access through all refs and reflogs.

- [Wiring] The dashboard only invokes the new subcommand if the launcher text contains a `--chat-rules)` case, but the implementation step calls for a subcommand block after `--status` without requiring that case syntax. The existing early subcommands use `if` blocks, so following that pattern produces a script the dashboard never calls. — [.plans/20261129-085805-pipeline-permission-gaps.md:164](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:164), [.plans/20261129-085805-pipeline-permission-gaps.md:170](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:170), [auto-pipeline.sh:592](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:592) — Specify a matching declaration and detection mechanism, and test the real rendered launcher through the dashboard instead of only a fake launcher that already contains the expected case.

### Non-blocking concerns

- [Verification] Claude Code’s actual permission matching remains unverified by the proposed automated harness. The plan correctly identifies this limitation and schedules an owner check, but its result is needed before relying on the permission boundary. — [.plans/20261129-085805-pipeline-permission-gaps.md:210](/Users/gorantubic/Workspace/claude-config/.plans/20261129-085805-pipeline-permission-gaps.md:210)

### Edge cases the plan should address

- History traversal through `--all` and `--reflog` can reveal stash or other uncommitted history without spelling `stash`.
- The dashboard integration should exercise the rendered script’s actual subcommand declaration and fail closed when it is absent.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [ ] Wiring & registration matches the code
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] “How to verify” commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085805-pipeline-permission-gaps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Narrow or otherwise enforce the main-checkout and sibling history permissions so indirect traversal such as `git log -p --all` and `git log -p --reflog` cannot expose stashed or other uncommitted history. Add tests for these forms; denying the literal word `stash` does not cover them. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:68, .plans/20261129-085805-pipeline-permission-gaps.md:158, .plans/20261129-085805-pipeline-permission-gaps.md:159)
2. Specify a `--chat-rules` declaration that matches the dashboard's detection, or change detection to match the actual declaration. Add an integration test using the rendered launcher: the current test fake already contains the case syntax that the implementation step does not require. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:164, .plans/20261129-085805-pipeline-permission-gaps.md:170, .plans/20261129-085805-pipeline-permission-gaps.md:204)

SHOULD FIX:
1. Keep the real Claude Code permission-matching check explicit as a prerequisite to relying on the new rules; the automated matcher does not prove that behavior. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:210)

ADD THESE EDGE CASES:
- History access through `--all` and `--reflog` without the word `stash`.
- Dashboard detection of the actual rendered launcher, including an older launcher without the subcommand.

Do not change anything the validation did not flag.
```