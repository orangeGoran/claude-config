## Plan validation (codex): 20261130-130004-fleet-owner-values.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] `--set` writes rendered paths without the symlink guard used by the upgrade runner — `skills/bootstrap-project/scripts/upgrade-run.mjs:469` and `.plans/20261130-130004-fleet-owner-values.md:114` — a rendered path or parent directory that is a symlink can make the command write outside the worktree. Apply the existing symlink check before any writes, including stage and answers-file handling, and test the refusal.
- [Validation] `partsOff()` removes `reviewStatus` before `checkParams()` runs — `.plans/20261130-130004-fleet-owner-values.md:111` and `skills/bootstrap-project/scripts/render.mjs:215` — this also hides an invalid `reviewStatus` that equals the board status, although the plan says that error remains hard. Suppress only the missing-value errors; preserve and test unrelated validation errors.
- [Integration] The plan places value processing before the owner’s local edits are committed — `.plans/20261130-130004-fleet-owner-values.md:119` and `skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:94` — `--set` can modify the same paths before the skill preserves those edits, defeating its ownership rule and mixing changes in the value commit. Commit local edits first, then process values; include manually merged paths in the value commit.
- [Recovery] `--set` saves the value and new hash even when paths need manual merging — `.plans/20261130-130004-fleet-owner-values.md:33` — after an interruption, the key is no longer pending and a retry is rejected, while the saved hash can hide unfinished file changes. Define a durable, retryable completion state and only mark the value complete after all required merges are committed.
- [Availability] The PR always offers the continued upgrade chat, but the runner starts a session only when there are changed files — `.plans/20261130-130004-fleet-owner-values.md:34` and `skills/bootstrap-project/scripts/upgrade-run.mjs:474` — a run with only new or merge files can create a PR with no session, leaving projects without `pr-feedback` no usable answer path. Provide an answer path for that case and test it.

### Non-blocking concerns

- [Verification] The dependency plan’s merged implementation is not yet present in this checkout, so its final integration cannot be verified — `.plans/20261130-130004-fleet-owner-values.md:110` — revalidate the affected steps against the merged dependency before implementation.
- [Documentation] The plan says a project shows `bootstrap update` while a value is missing, but also specifies that matching saved and current hashes do not trigger another upgrade — `.plans/20261130-130004-fleet-owner-values.md:38` — describe the state after the fallback upgrade accurately.

### Edge cases the plan should address

- Both review-gate values are missing and supplied separately — the first answer must remain recoverable while the second is pending.
- A value contains a quote or shell metacharacter — construct the command safely and reject invalid values before any write.
- A feedback run stops after push but before updating the PR body or replying — retry must recognize completed work without rejecting the already-set key or ticking an unresolved box.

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
- [ ] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-130004-fleet-owner-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Apply the upgrade runner’s symlink protection to every --set destination before any write, including the answers file, and add refusal tests. (evidence: skills/bootstrap-project/scripts/upgrade-run.mjs:469; .plans/20261130-130004-fleet-owner-values.md:114)
2. Preserve unrelated reviewStatus validation when suppressing missing owner-value errors, and test a reviewStatus equal to the board status. (evidence: skills/bootstrap-project/scripts/render.mjs:215; .plans/20261130-130004-fleet-owner-values.md:111)
3. Preserve and commit the owner’s local edits before processing value comments, and include manually merged paths in the value commit. (evidence: skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:94; .plans/20261130-130004-fleet-owner-values.md:119)
4. Define a durable, retryable state for --set when manual merges remain, and mark the value complete only after the required merges are committed. (evidence: .plans/20261130-130004-fleet-owner-values.md:33)
5. Provide and test an answer path when an upgrade creates a PR without starting a Claude session and pr-feedback is unavailable. (evidence: skills/bootstrap-project/scripts/upgrade-run.mjs:474; .plans/20261130-130004-fleet-owner-values.md:34)

SHOULD FIX:
1. Revalidate integration against the merged ends-clean dependency before implementation. (evidence: .plans/20261130-130004-fleet-owner-values.md:110)
2. Correct the documentation of dashboard state after a fallback upgrade has saved its hash. (evidence: .plans/20261130-130004-fleet-owner-values.md:38)

ADD THESE EDGE CASES:
- Both review-gate values are missing and supplied separately.
- A value contains a quote or shell metacharacter.
- A feedback run stops after push but before the PR body update or comment reply.

Do not change anything the validation did not flag.
```