## Plan validation (codex): 20261213-002653-bootstrap-suggest-values.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Verification permissions] The verification command `node skills/bootstrap-project/scripts/render.mjs . --gaps` has no matching headless allow rule. The listed Node rules cover other scripts, and the plan adds no rule for this command — `.plans/20261213-002653-bootstrap-suggest-values.md:161`, `.claude/settings.json:33` — the pipeline will stop when it reaches the command. Replace it with an allowed, meaningful check or add the required command registration and permission in accordance with the project rules.
- [Fresh setup] The plan calls for `--gaps` before the fresh-setup summary, but the existing CLI requires a complete, valid answers file before it handles modes, and the plan only makes the new modes lenient like `--set` — `.plans/20261213-002653-bootstrap-suggest-values.md:106`, `skills/bootstrap-project/scripts/render.mjs:1617`, `skills/bootstrap-project/scripts/render.mjs:1623`, `skills/bootstrap-project/SKILL.md:37` — a fresh or incomplete interview can fail before suggestions are shown. Define how provisional answers are supplied and validated, and how accepted suggestions are saved after approval; add a fresh-setup test.
- [Suite coverage] The unit-path algorithm excludes whole folders when their current files are Markdown, images, or match e2e paths, and excludes named root files without establishing whether the unit suite depends on them — `.plans/20261213-002653-bootstrap-suggest-values.md:95`, `.claude/scripts/suite-mark.mjs:601` — an accepted suggestion can make `covers full` skip a necessary final unit run after a dependency changes or a new file appears in an excluded folder. Make the suggestion conservative, or require explicit review of exclusions, and test changes to excluded and newly added paths.
- [Command behavior] Replacing a package-script invocation with the runner directly does not account for package-manager lifecycle scripts such as `pretest` and `posttest` — `.plans/20261213-002653-bootstrap-suggest-values.md:93`, `.plans/20261213-002653-bootstrap-suggest-values-parent.md:22` — the proposed command can silently omit setup or checks even when the `test` script itself is a direct runner call. Detect applicable lifecycle scripts and withhold the rewrite, with tests.
- [Dependent suggestions] The report permits selecting suggestions individually, but `pipeline.shards.full` requires the command’s `<shard>` mark and is refused when taken alone; the prescribed per-suggestion calls do not specify an atomic group or ordering — `.plans/20261213-002653-bootstrap-suggest-values.md:105`, `.plans/20261213-002653-bootstrap-suggest-values.md:109`, `skills/bootstrap-project/scripts/render.mjs:211` — accepting both suggestions can fail depending on call order, and accepting only shards cannot work. Present and apply dependent values as one atomic choice, or define valid independent choices and test both.
- [Retry and decline] The plan requires `--decline` to reject a key that is no longer a current gap, but also requires a repeated decline to succeed without duplication — `.plans/20261213-002653-bootstrap-suggest-values.md:96`, `.plans/20261213-002653-bootstrap-suggest-values.md:105`, `.plans/20261213-002653-bootstrap-suggest-values.md:138` — the second call cannot satisfy both rules. Specify an idempotent retry for already-declined known keys while still rejecting unknown keys.
- [Proof and rollback] The proof runs the rendered suite after `--take`, but the shared writer can leave changed files in `mergeByHand` or `config`; the plan does not require resolving those results before the proof or restoring those files on failure — `skills/bootstrap-project/scripts/render.mjs:1549`, `skills/bootstrap-project/scripts/render.mjs:1567`, `.plans/20261213-002653-bootstrap-suggest-values.md:109` — the proof can run the old command, and rollback can leave answers and files inconsistent. Specify handling of every write result, proof against the actual new command, and complete restoration of affected answers and files.

### Non-blocking concerns

- [References] The claim that `upgrade-run.mjs` is the only `--json` consumer omits repository tests that also consume it — `.plans/20261213-002653-bootstrap-suggest-values.md:86`, `test/bootstrap-project.test.mjs:25` — update the consumer inventory and retain the relevant regression coverage.
- [Example] Four shards each needing three cores do not all fit concurrently in a budget of ten — `.plans/20261213-002653-bootstrap-suggest-values.md:23` — describe the queued execution accurately.
- [Release note] The changelog rules require the validator to pass, but the verification list omits it — `changelog.d/AGENTS.md:7`, `.plans/20261213-002653-bootstrap-suggest-values.md:154` — add the allowed validation command.

### Edge cases the plan should address

- A tracked folder name containing regular-expression metacharacters — folder patterns need escaping as root-file patterns do.
- A suite with an existing `<workers>` mark but no `<shard>` mark — define how a shard suggestion can be applied without an invalid intermediate state.
- A missing lockfile, a failed `git ls-files`, or no tracked files — avoid treating incomplete facts as evidence that an empty or narrow path list is safe.
- A before or after test run whose test count cannot be determined — do not report the proof as passed without comparable counts.
- A user accepts a suggestion after repository facts change — recomputation at `--take` can save a value different from the one approved.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
Update the plan at .plans/20261213-002653-bootstrap-suggest-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the unallowed render --gaps verification command with an allowed meaningful check, or register the command and its headless permission under the project rules. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:161, .claude/settings.json:33)
2. Define how fresh setup supplies and validates provisional answers before the summary, then saves accepted suggestions after approval; add a fresh-setup test. (evidence: skills/bootstrap-project/scripts/render.mjs:1617, skills/bootstrap-project/scripts/render.mjs:1623, skills/bootstrap-project/SKILL.md:37)
3. Make unit-path suggestions conservative about excluded and future paths, or require explicit review of exclusions; test changes to excluded and newly added paths so the final suite is not incorrectly skipped. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:95, .claude/scripts/suite-mark.mjs:601)
4. Detect applicable package-manager lifecycle scripts and withhold direct runner rewrites when they would omit those scripts; add tests. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:93, .plans/20261213-002653-bootstrap-suggest-values-parent.md:22)
5. Make dependent command and shard suggestions an atomic choice, or define valid independent choices and application order; test partial and combined acceptance. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:105, .plans/20261213-002653-bootstrap-suggest-values.md:109, skills/bootstrap-project/scripts/render.mjs:211)
6. Make repeated declines of known already-declined keys idempotent while still rejecting unknown keys, and align the rules and tests. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:96, .plans/20261213-002653-bootstrap-suggest-values.md:105, .plans/20261213-002653-bootstrap-suggest-values.md:138)
7. Specify how to resolve mergeByHand and config results before proof, prove the actual new command, and restore all affected answers and files if proof fails. (evidence: skills/bootstrap-project/scripts/render.mjs:1549, skills/bootstrap-project/scripts/render.mjs:1567, .plans/20261213-002653-bootstrap-suggest-values.md:109)

SHOULD FIX:
1. Include the repository test consumers in the --json consumer inventory. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:86, test/bootstrap-project.test.mjs:25)
2. Correct the example of four three-core shards under a ten-core budget. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:23)
3. Add the required changelog validation command to verification. (evidence: changelog.d/AGENTS.md:7, .plans/20261213-002653-bootstrap-suggest-values.md:154)

ADD THESE EDGE CASES:
- Escape regular-expression metacharacters in tracked folder names.
- Handle an existing <workers> mark without a <shard> mark when suggesting shards.
- Handle missing lockfiles, failed git ls-files, and no tracked files without treating incomplete facts as safe coverage.
- Treat unavailable or incomparable test counts as an unproven result.
- Ensure --take does not save a recomputed suggestion that differs from the value the owner approved.

Do not change anything the validation did not flag.
```