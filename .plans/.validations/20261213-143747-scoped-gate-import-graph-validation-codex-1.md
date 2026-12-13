## Plan validation (codex): 20261213-143747-scoped-gate-import-graph.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Coverage] The name-key fallback runs only when the graph finds *no* test for a changed file. A direct graph edge can therefore suppress another relevant test that reaches the file through a dynamic path or a language the graph does not read. The current implementation checks every unit test’s text, and it recognizes test extensions beyond JS and TS. Removing the full-run fallback makes this a coverage regression. — [plan:41](/Users/gorantubic/Workspace/claude-config/.plans/20261213-143747-scoped-gate-import-graph.md:41), [suite-mark.mjs:76](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:76), [suite-mark.mjs:438](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:438) — Preserve a conservative selection for tests the graph cannot resolve, and add a mixed direct-import/dynamic-path case.

- [Tests] The plan replaces one threshold test but omits the separate marked-run test that also expects the removed threshold failure. It will fail after the limit is removed. — [suite-mark.selftest.mjs:1103](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:1103) — Update that case to verify successful selection since the mark.

- [Verification] The plan requires `grep` to find no occurrence of `too many tests`, while also requiring the replacement self-test to assert that this exact text is absent from output. Following both instructions leaves a match, so the verification cannot pass. — [plan:99](/Users/gorantubic/Workspace/claude-config/.plans/20261213-143747-scoped-gate-import-graph.md:99), [plan:103](/Users/gorantubic/Workspace/claude-config/.plans/20261213-143747-scoped-gate-import-graph.md:103) — Make the check distinguish obsolete behavior from the negative assertion.

- [Behavior] The folder-test instruction does not match the stated `TEST_FILE_RE`: it accepts `.test.` and `.spec.`, but the existing rule also accepts `_test.` and `-spec.` names. Those tests can be skipped during implement. — [plan:101](/Users/gorantubic/Workspace/claude-config/.plans/20261213-143747-scoped-gate-import-graph.md:101), [suite-mark.mjs:76](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:76) — Specify the complete existing naming and exclusion rules in both skill templates.

### Non-blocking concerns

- [Alias parsing] Removing comment markers without respecting JSON strings can corrupt valid config values containing `//` or `/*`. Use string-aware comment removal and cover such a value. — [plan:95](/Users/gorantubic/Workspace/claude-config/.plans/20261213-143747-scoped-gate-import-graph.md:95)
- [Verification] The changelog validator is authorized by the changelog rules and headless allow list, but is absent from the root Commands table. Add the command there if it is intended as a pipeline verification command. — [changelog.d/AGENTS.md:7](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:7), [AGENTS.md:92](/Users/gorantubic/Workspace/claude-config/AGENTS.md:92)

### Edge cases the plan should address

- A changed file has both a statically resolved test and a test using a dynamic path or a non-JS language — the latter must not disappear merely because the former is found.
- Folder tests named `orders_test.py` or `orders-spec.ts` — both match the existing test-name rule.
- A marked run selects at least half the suite — it must return the selected tests successfully.
- A config string contains comment-like characters — alias parsing must preserve the string.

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
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-143747-scoped-gate-import-graph.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Preserve conservative coverage for tests whose paths the graph cannot resolve even when another test reaches the changed file through the graph. Add a mixed direct-import and dynamic-path or non-JS test case. The current name-key check considers every unit test, including non-JS test files. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:76, skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:438, .plans/20261213-143747-scoped-gate-import-graph.md:41)
2. Update the separate marked-run self-test that expects the removed threshold failure, and verify successful selection since the mark. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:1103)
3. Make the grep verification distinguish obsolete threshold behavior from the required negative assertion containing the same text. (evidence: .plans/20261213-143747-scoped-gate-import-graph.md:99, .plans/20261213-143747-scoped-gate-import-graph.md:103)
4. Specify the complete existing unit-test naming and exclusion rules in both implement skill templates, including underscore and hyphen separators. (evidence: .plans/20261213-143747-scoped-gate-import-graph.md:101, skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:76)

SHOULD FIX:
1. Make config comment removal respect quoted strings, and test a string containing comment-like characters. (evidence: .plans/20261213-143747-scoped-gate-import-graph.md:95)
2. Add the changelog validator to the root Commands table if the pipeline will run it as a verification command. (evidence: changelog.d/AGENTS.md:7, AGENTS.md:92)

ADD THESE EDGE CASES:
- A changed file has both a direct graph-reachable test and a test using a dynamic path or a non-JS language.
- Folder tests use names such as orders_test.py and orders-spec.ts.
- A marked run selects at least half the suite and succeeds.
- A config string contains comment-like characters.

Do not change anything the validation did not flag.
```