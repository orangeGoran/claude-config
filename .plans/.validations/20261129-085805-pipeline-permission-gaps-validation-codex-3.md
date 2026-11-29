## Plan validation (codex): 20261129-085805-pipeline-permission-gaps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The proposed history rules expose staged files in the main checkout and sibling repos. `Bash(git -C <root> show*)` permits `git -C <root> show :<path>`, which reads the index, including uncommitted staged content. The plan says these rules expose committed state only and uses that claim to protect the owner’s work — `.plans/20261129-085805-pipeline-permission-gaps.md:57`, `.plans/20261129-085805-pipeline-permission-gaps.md:68`, `.plans/20261129-085805-pipeline-permission-gaps.md:159` — restrict or remove rules that can read the index, and test staged-file access as well as committed-history access.

### Non-blocking concerns

- [Verification] The tests exercise the launcher’s matcher, while the plan leaves actual Claude Code matching to an owner check after merge. The security of exact push rules and option denials therefore remains unverified during the plan run — `.plans/20261129-085805-pipeline-permission-gaps.md:208`, `.plans/20261129-085805-pipeline-permission-gaps.md:239` — record that limitation in the review and perform the stated throwaway-repo check before upgrading projects.

### Edge cases the plan should address

- A staged file in the main checkout or a sibling repo — a history-looking `git show :<path>` command can disclose it.
- Claude Code matching differs from `rule_matches()` — the fake matcher cannot prove that a refspec, force push or file-writing option is refused.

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
Update the plan at .plans/20261129-085805-pipeline-permission-gaps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Restrict or remove the main-checkout and sibling-repo git show rules so they cannot read staged, uncommitted files. A command such as git -C <root> show :<path> reads the index despite the plan's committed-history-only boundary. Add tests for staged-file access and for the intended committed-history reads. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:57, .plans/20261129-085805-pipeline-permission-gaps.md:68, .plans/20261129-085805-pipeline-permission-gaps.md:159)

SHOULD FIX:
1. Keep the actual Claude Code matcher check visible as a security verification limitation and perform the throwaway-repo check before projects are upgraded. The unit tests use the launcher's matcher, not Claude Code's. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:208, .plans/20261129-085805-pipeline-permission-gaps.md:239)

ADD THESE EDGE CASES:
- A staged file in the main checkout or a sibling repo accessed through git show :<path>.
- Claude Code matching differs from rule_matches() for exact push rules and denied options.

Do not change anything the validation did not flag.
```