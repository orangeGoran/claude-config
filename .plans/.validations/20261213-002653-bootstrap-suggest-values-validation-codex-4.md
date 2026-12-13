## Plan validation (codex): 20261213-002653-bootstrap-suggest-values.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] The Markdown exclusion is not proven safe by searching tracked test files for the literal text `.md`. Tests can discover Markdown through a directory scan, a glob, a helper, or a fixture manifest without naming `.md` in the test file. The suggested `unitPaths` would then let the Final unit run skip a change that affects the suite — `.plans/20261213-002653-bootstrap-suggest-values.md:112`, `skills/bootstrap-project/references/contracts.md:272` — keep Markdown covered unless the plan establishes a conservative way to prove it is outside the suite’s inputs.
- [Command parsing] The proposed shell-character rejection includes `<` and `>`, but existing valid commands contain managed marks such as `<workers>` and `<file>`. The current validator removes recognized marks before checking shell characters. A literal implementation would reject the plan’s own scoped-command example and commands that already have a managed worker mark — `.plans/20261213-002653-bootstrap-suggest-values.md:103`, `.plans/20261213-002653-bootstrap-suggest-values.md:106`, `skills/bootstrap-project/scripts/render.mjs:188` — specify the same mark-aware check and test it for both resolved package-script arguments and direct commands.
- [Proof and rollback] The proof associates a failed full run with the command and shard value, but does not put back `pipeline.unitPaths` when the suite cannot be proven. The plan saves that value before the proof, and its parent requires an unproven value to be restored — `.plans/20261213-002653-bootstrap-suggest-values.md:139`, `.plans/20261213-002653-bootstrap-suggest-values-parent.md:24` — define which proof validates `unitPaths` and restore it when that proof fails or cannot be completed.

### Non-blocking concerns

- [Performance] Adding `findGaps()` to every `--json` render makes the existing unattended upgrade read tracked test-file contents and run `git ls-files`, even though that consumer currently ignores `gaps` — `.plans/20261213-002653-bootstrap-suggest-values.md:102`, `skills/bootstrap-project/scripts/upgrade-run.mjs:832` — bound or document the cost and behavior for unreadable or large test files.

### Edge cases the plan should address

- A test or helper discovers Markdown through a glob or directory traversal without containing the literal text `.md` — excluding Markdown can skip a needed suite run.
- A valid command contains `<workers>` or `<file>` after package-script expansion — the parser must preserve recognized marks while still rejecting shell operators.
- The full proof fails, its count is unavailable, or the session cannot complete it after `unitPaths` was saved — the unproven value needs an explicit rollback.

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
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261213-002653-bootstrap-suggest-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Keep Markdown covered by pipeline.unitPaths unless the plan establishes a conservative way to prove it is outside the suite’s inputs. A literal `.md` search in tracked test files misses indirect reads through helpers, globs and directory scans. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:112; skills/bootstrap-project/references/contracts.md:272)
2. Specify a mark-aware shell-character check that preserves valid <workers> and <file> marks in direct commands and resolved package-script arguments, and add tests for those cases. The existing validator removes recognized marks before its shell-character check. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:103; .plans/20261213-002653-bootstrap-suggest-values.md:106; skills/bootstrap-project/scripts/render.mjs:188)
3. Define which proof validates pipeline.unitPaths and restore its before value when that proof fails or cannot be completed. The parent requires every unproven value to be put back. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:139; .plans/20261213-002653-bootstrap-suggest-values-parent.md:24)

SHOULD FIX:
1. Bound or document the cost and behavior of reading tracked test files during --json renders, including unreadable or large files. (evidence: .plans/20261213-002653-bootstrap-suggest-values.md:102; skills/bootstrap-project/scripts/upgrade-run.mjs:832)

ADD THESE EDGE CASES:
- A test or helper discovers Markdown through a glob or directory traversal without containing the literal text `.md`.
- A valid direct or package-script command contains <workers> or <file>.
- The full proof fails, its count is unavailable, or the session cannot complete it after pipeline.unitPaths was saved.

Do not change anything the validation did not flag.
```