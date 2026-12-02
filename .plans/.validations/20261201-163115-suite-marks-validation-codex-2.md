## Plan validation (codex): 20261201-163115-suite-marks.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Correctness] The submodule entry records only its `HEAD`, so edits to tracked or untracked files inside a submodule can leave the entry unchanged. A check can then skip a suite even though its input changed — `.plans/20261201-163115-suite-marks.md:94` and `.plans/20261201-163115-suite-marks.md:99` — include the submodule’s relevant working-tree state, or fail closed when it is dirty. Add tests for edits and untracked files inside a submodule.
- [Correctness] JSON normalization parses and reserializes the whole version file. It therefore ignores formatting changes throughout that file, although the owner excluded only the version field. The TOML rule also removes the first matching `version` line regardless of its table, which can hide a dependency version change — `.plans/20261201-163115-suite-marks.md:21` and `.plans/20261201-163115-suite-marks.md:93` — remove only the intended version field while preserving all other content, and test unrelated formatting and TOML version fields.

### Non-blocking concerns

- [Verification] The plan says the new script takes the same file set as the existing tree mark, but its merge-base diff and untracked-file list use a different baseline from the existing working-tree mark — `.plans/20261201-163115-suite-marks.md:44` and `.plans/20261201-163115-suite-marks.md:91` — describe the intended difference and its consequences.
- [Verification] A real pipeline’s reuse behavior remains unverified by the planned automated tests; the plan delegates it to the first upgraded run — `.plans/20261201-163115-suite-marks.md:157` — retain that open item and record its outcome when such a run occurs.

### Edge cases the plan should address

- A submodule is uninitialized or contains changes after a green run — the check must not report unchanged without proving the tested content is unchanged.
- A version file contains more than one `version` field, or changes outside the excluded field — those changes must count.
- A malformed mark has valid JSON and the expected version and suite but invalid or missing remaining fields — it should fail closed rather than authorize reuse.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261201-163115-suite-marks.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make submodule comparison account for relevant tracked and untracked working-tree changes, or fail closed when a submodule is dirty. Add tests proving that changes inside a submodule cannot produce an unchanged result. (evidence: .plans/20261201-163115-suite-marks.md:94 and .plans/20261201-163115-suite-marks.md:99)
2. Exclude only the intended version field while preserving all other JSON and TOML content for comparison. Add tests for unrelated formatting changes and multiple TOML version fields, including a dependency version. (evidence: .plans/20261201-163115-suite-marks.md:21 and .plans/20261201-163115-suite-marks.md:93)

SHOULD FIX:
1. Explain how the merge-base file set differs from the existing working-tree mark and why that difference is intended. (evidence: .plans/20261201-163115-suite-marks.md:44 and .plans/20261201-163115-suite-marks.md:91)
2. Keep the first upgraded pipeline run as an open verification item and record its outcome when it runs. (evidence: .plans/20261201-163115-suite-marks.md:157)

ADD THESE EDGE CASES:
- An uninitialized submodule and tracked or untracked changes within a submodule after a green run.
- A version file with multiple version fields or changes outside the excluded field.
- Valid JSON marks with the expected version and suite but missing or invalid remaining fields; fail closed.

Do not change anything the validation did not flag.
```