## Plan validation (codex): 20261211-215548-test-line-guards.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Guard bypass] The non-test row pass rule runs before test-prefix matching and accepts any segment starting with that row’s prefix. If a non-test row is `npm run` and a test row is `npm run test`, the test command passes the guard. The plan does not require resolving overlapping prefixes by specificity or rejecting ambiguous configuration — [.plans/20261211-215548-test-line-guards.md:40](/Users/gorantubic/Workspace/claude-config/.plans/20261211-215548-test-line-guards.md:40), [.plans/20261211-215548-test-line-guards.md:42](/Users/gorantubic/Workspace/claude-config/.plans/20261211-215548-test-line-guards.md:42) — Test runs can bypass the line — Compare matching test and non-test prefixes before applying the exemption, and add an overlap test.

- [Guard bypass] Project test prefixes are matched only before wrappers are skipped. A configured custom test command such as `make check-all` is blocked directly but passes as `env CI=1 make check-all` or `timeout 60 make check-all`, because it is not in the known runner list — [.plans/20261211-215548-test-line-guards.md:41](/Users/gorantubic/Workspace/claude-config/.plans/20261211-215548-test-line-guards.md:41), [.plans/20261211-215548-test-line-guards.md:154](/Users/gorantubic/Workspace/claude-config/.plans/20261211-215548-test-line-guards.md:154) — Configured tests can run outside the line — Match project prefixes after supported wrappers as well, preserving their row mapping, and test wrapped custom commands.

- [Guard bypass] The fixed self-test exemption checks the relative command spelling but does not require the hook’s working directory to be the project root or exclude an earlier `cd`. Thus `cd other && node --test .claude/scripts/check-slot.selftest.mjs` can run a different file under an exempt name — [.plans/20261211-215548-test-line-guards.md:42](/Users/gorantubic/Workspace/claude-config/.plans/20261211-215548-test-line-guards.md:42), [.plans/20261211-215548-test-line-guards.md:130](/Users/gorantubic/Workspace/claude-config/.plans/20261211-215548-test-line-guards.md:130) — A project test can evade the guard — Apply the same root and prior-directory-change checks used for the line-script exemption, and test both cases.

### Non-blocking concerns

- [Verification] The plan records the real Claude hook and Codex sandbox behavior as owner checks after the upgrade; those integration claims are **not verified** by this reading review — [.plans/20261211-215548-test-line-guards.md:144](/Users/gorantubic/Workspace/claude-config/.plans/20261211-215548-test-line-guards.md:144), [.plans/20261211-215548-test-line-guards.md:188](/Users/gorantubic/Workspace/claude-config/.plans/20261211-215548-test-line-guards.md:188) — Retain those checks and record their results after the upgrade.

### Edge cases the plan should address

- A non-test prefix that is shorter than a configured test prefix — the pass rule must not hide the test command.
- A custom configured test command behind `env` or `timeout` — wrapper handling must preserve project-row matching.
- A core self-test filename resolved from a subdirectory or after `cd` — the exemption must apply only to the project’s actual core script.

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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261211-215548-test-line-guards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Resolve overlapping test and non-test command prefixes before applying the non-test pass rule, so a shorter non-test prefix cannot exempt a configured test command. Add a test for the overlap. (evidence: .plans/20261211-215548-test-line-guards.md:40 and :42)
2. Match configured project test prefixes after supported wrappers as well as before them, preserving the row mapping. Add tests for custom commands such as `env CI=1 make check-all` and `timeout 60 make check-all`. (evidence: .plans/20261211-215548-test-line-guards.md:41 and :154)
3. Restrict the fixed core self-test exemption to the actual project-root script: require the root working directory and no preceding directory change for a relative path. Test a subdirectory and a preceding `cd`. (evidence: .plans/20261211-215548-test-line-guards.md:42 and :130)

SHOULD FIX:
1. Retain the post-upgrade Claude hook and Codex sandbox checks, and record their results; these integrations cannot be verified by reading alone. (evidence: .plans/20261211-215548-test-line-guards.md:144 and :188)

ADD THESE EDGE CASES:
- A non-test prefix shorter than a configured test prefix.
- A custom project test command behind `env` or `timeout`.
- A core self-test filename resolved from a subdirectory or after `cd`.

Do not change anything the validation did not flag.
```