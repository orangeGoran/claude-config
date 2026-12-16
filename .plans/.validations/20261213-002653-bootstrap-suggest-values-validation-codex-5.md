## Plan validation (codex): 20261213-002653-bootstrap-suggest-values.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The proposed `unitPaths` scan cannot prove that Markdown is irrelevant to tests. It ignores code under `.claude/` and `.codex/`, and a test can construct an extension or obtain a path from configuration without containing `.md` or `markdown`. The resulting pattern can cause the final unit suite to skip a Markdown change that affects tests — `.plans/20261213-002653-bootstrap-suggest-values.md:114`, `.claude/scripts/suite-mark.mjs:975` — Use a conservative rule that does not exclude Markdown without reliable evidence, and cover indirect reads and excluded directories in tests.
- [Proof flow] The proof always starts with “Test (full)” when *any* test command changes, including `testE2e` or `testScoped`, although the plan permits gaps when `stack.commands.test` is absent — `.plans/20261213-002653-bootstrap-suggest-values.md:123`, `.plans/20261213-002653-bootstrap-suggest-values.md:144` — An e2e-only project can reach a nonexistent full-suite command and cannot complete the required proof. Run the full-suite proof only when a full command or its shard value changed; prove scoped and e2e changes with their own available rows.

### Non-blocking concerns

- [Dependencies] A declined `stack.commands.test` can leave a suggested `pipeline.shards.full` gap whose required command is unavailable for `--take` — `.plans/20261213-002653-bootstrap-suggest-values.md:119`, `.plans/20261213-002653-bootstrap-suggest-values.md:136` — Report the shard suggestion as unavailable when its dependency is declined, and test that case.

### Edge cases the plan should address

- A Markdown file is read through a computed path, configuration, or code under `.claude/` or `.codex/` — the scan must not treat that absence of literal text as proof that the file is irrelevant.
- A project has an e2e command but no full unit-test command — its e2e suggestion still needs a usable proof path.
- A shard suggestion depends on a command the owner previously declined — the report must not present an action that cannot be taken.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-002653-bootstrap-suggest-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the Markdown exclusion proof with a conservative rule that cannot skip a needed unit-suite run when a test reads Markdown through a computed path, configuration, or code under .claude/ or .codex/. Add tests for these cases. The literal-text scan is not sufficient evidence that Markdown is irrelevant (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:114; .claude/scripts/suite-mark.mjs:975).
2. Make the full-suite proof conditional on a changed full command or its shard value, and prove scoped and e2e command changes with their own available test rows. Cover a project with an e2e command and no full unit-test command (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:123, .plans/20261213-002653-bootstrap-suggest-values.md:144).

SHOULD FIX:
1. Make a shard suggestion unavailable when its required stack.commands.test change was declined, and add a test for that dependency (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:119, .plans/20261213-002653-bootstrap-suggest-values.md:136).

ADD THESE EDGE CASES:
- Markdown is read through a computed path, configuration, or code under .claude/ or .codex/.
- A project has an e2e command but no full unit-test command.
- A shard suggestion depends on a command the owner previously declined.

Do not change anything the validation did not flag.
```