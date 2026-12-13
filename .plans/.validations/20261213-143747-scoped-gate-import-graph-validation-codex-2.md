## Plan validation (codex): 20261213-143747-scoped-gate-import-graph.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Test selection] The folder-test rule excludes files with an `e2e` name part but omits configured `pipeline.e2ePaths`. A test such as `it/orders.test.js` can therefore run during implement even though the scoped gate excludes it. The plan’s claim that both rules agree is incorrect — `.plans/20261213-143747-scoped-gate-import-graph.md:49`, `:104`; `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:356`. Specify that both implement skills also honor the configured patterns, and add a case for a configured end-to-end path without `e2e` in its name.

- [Graph coverage] Once any test reaches a changed file, the plan drops name-key matches for all other JS/TS tests, including tests whose runtime-built paths the graph cannot resolve. This can make the scoped gate miss tests that it selects today, before plan 2 removes the full-run fallback — `.plans/20261213-143747-scoped-gate-import-graph.md:41`, `:100`; `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:440`. Preserve a conservative fallback for tests whose links cannot be resolved, or obtain an owner decision that explicitly accepts the coverage loss before removing the fallback. Add a mixed direct-import and runtime-built-path test.

- [Verification command] The changelog validation command is allowed and exists, but it is absent from both the root Commands table and the package manifest. The plan’s verification process requires commands to come from those sources — `.plans/20261213-143747-scoped-gate-import-graph.md:163`; `AGENTS.md:100`; `.claude/skills/changelog-entry/SKILL.md:66`. Add the command to the Commands table in the plan’s scope, or use a documented equivalent.

### Non-blocking concerns

- [Configuration parsing] The instruction to remove trailing commas does not say to restrict removal to outside strings. A value containing `,}` or `,]` could be changed before JSON parsing — `.plans/20261213-143747-scoped-gate-import-graph.md:98`. Specify string-aware removal and test an affected string.

- [Fixture update] The existing no-limit self-test has a second, exactly-half scenario with its own old assertion. The plan replaces the case but does not explicitly describe its disposition — `skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:960`. Update that scenario to assert successful selection as well.

### Edge cases the plan should address

- A configured end-to-end folder whose name contains no `e2e` part — the implement rule must not run those tests as unit tests.
- A changed file reached by one static import and another test’s runtime-built path — the static edge must not silently suppress the latter test’s existing match.
- A TS configuration string containing `,}` or `,]` — trailing-comma cleanup must preserve its contents.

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
Update the plan at .plans/20261213-143747-scoped-gate-import-graph.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make both implement folder-test rules honor configured pipeline.e2ePaths as well as the e2e name part. Add a case for a configured end-to-end path without e2e in its name. (Evidence: .plans/20261213-143747-scoped-gate-import-graph.md:104; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:356.)
2. Preserve a conservative fallback for JS/TS tests whose runtime-built links cannot be resolved when another test has a graph edge to the same changed file, or obtain an explicit owner decision accepting that coverage loss before the full-run fallback is removed. Add a mixed static-import and runtime-built-path case. (Evidence: .plans/20261213-143747-scoped-gate-import-graph.md:41 and :100; skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:440.)
3. Add the changelog validation command to the root Commands table in the plan’s scope, or replace it with a documented equivalent. (Evidence: .plans/20261213-143747-scoped-gate-import-graph.md:163; AGENTS.md:100; .claude/skills/changelog-entry/SKILL.md:66.)

SHOULD FIX:
1. Specify string-aware trailing-comma removal for TS configuration and test string values containing ,} and ,]. (Evidence: .plans/20261213-143747-scoped-gate-import-graph.md:98.)
2. Update the existing exactly-half self-test scenario to assert successful selection after the limit is removed. (Evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.selftest.mjs:960.)

ADD THESE EDGE CASES:
- A configured end-to-end folder whose name has no e2e part.
- A changed file reached by one static import and another test’s runtime-built path.
- A TS configuration string containing ,} or ,].

Do not change anything the validation did not flag.
```