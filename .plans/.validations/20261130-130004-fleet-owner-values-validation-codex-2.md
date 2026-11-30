## Plan validation (codex): 20261130-130004-fleet-owner-values.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The plan assumes every value containing a quote fails validation, but the command-character check covers `changelog.validateCmd`, not `git.staging`. A staging value containing a single quote can escape the proposed shell argument. — `.plans/20261130-130004-fleet-owner-values.md:39`, `skills/bootstrap-project/scripts/render.mjs:142` — Pass values as arguments without constructing shell source, and validate each field for its intended use. Add a quote and shell-metacharacter test for `git.staging`.
- [Retry and data safety] `--set` writes the new value even when files need hand merges, while `/pr-feedback` skips a value already present in `bootstrap.json` and ticks its box. If the session stops before the merges or commit, the next run can mark unfinished work complete. — `.plans/20261130-130004-fleet-owner-values.md:33`, `.plans/20261130-130004-fleet-owner-values.md:39` — Persist or reconstruct the unfinished state, resume its merges and commit, and tick only after the value and all affected files are committed.
- [Data safety] The symlink preflight covers rendered paths but omits the answers file that `--set` always writes. The current renderer writes the answers path directly. A symlink at `.claude/bootstrap.json` or an ancestor can therefore write outside the repo despite the promised no-write refusal. — `.plans/20261130-130004-fleet-owner-values.md:33`, `skills/bootstrap-project/scripts/render.mjs:1131` — Include the actual answers path and its ancestors in the preflight, and test both an answers-file symlink and an ancestor symlink.
- [Integration shape] The setter compares the output of `plan()` for its before and after renders. `plan()` incorporates the current file’s CONFIG block into both results, so a change to a value represented there can disappear from the comparison; storing the new hash can then declare an unapplied value complete. — `.plans/20261130-130004-fleet-owner-values.md:112`, `skills/bootstrap-project/scripts/render.mjs:1069` — Compare template-derived before and after content independently of the current file, then explicitly preserve or report CONFIG differences. Test a changed owner value used in a CONFIG block.
- [Discrepancy] Step 3 assigns a `renderHash` on the `firstPlanTs` write. The existing first preview writes only the timestamp; saving the hash before files are applied can make a setup appear current without applying its render. — `.plans/20261130-130004-fleet-owner-values.md:111`, `skills/bootstrap-project/scripts/render.mjs:1166` — Keep the timestamp-only write separate from hash writes and test a fresh preview followed by `--status`.

### Non-blocking concerns

- [Verification] The plan depends on the ends-clean plan’s eventual merged implementation. Its symbols and final integration cannot be verified until that merge; step 0 checks two markers but should also reconcile the relevant merged control flow. — `.plans/20261130-130004-fleet-owner-values.md:108`.
- [Feedback handling] The plan does not specify how to resolve multiple authorized comments with different values for the same key, or ensure a rejected value comment is excluded from the ordinary comment-application loop. — `.plans/20261130-130004-fleet-owner-values.md:39`, `skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:95` — Define precedence or ask the owner, and explicitly exclude rejected comments from later application.

### Edge cases the plan should address

- A stop after writing answers but before hand merges, commit, push, or PR-body update — each retry must resume without claiming completion.
- A changed value in a CONFIG block — the new value must either reach the file or be reported for a hand merge.
- Conflicting authorized replies and an unauthorized reply for the same key — neither ambiguity nor the generic feedback loop should apply an unintended value.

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
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-130004-fleet-owner-values.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Replace the assumption that all values reject quotes with safe argument passing and field-appropriate validation. Add a git.staging test with a quote and shell metacharacters. (evidence: .plans/20261130-130004-fleet-owner-values.md:39; skills/bootstrap-project/scripts/render.mjs:142)
2. Define durable or reconstructable unfinished --set state so a retry resumes hand merges and commits after an interruption. Tick a PR box only after the value and all affected files are committed. Add interruption tests. (evidence: .plans/20261130-130004-fleet-owner-values.md:33; .plans/20261130-130004-fleet-owner-values.md:39)
3. Include the actual answers file and its ancestors in the symlink preflight before any write. Test both an answers-file symlink and an ancestor symlink. (evidence: .plans/20261130-130004-fleet-owner-values.md:33; skills/bootstrap-project/scripts/render.mjs:1131)
4. Compare template-derived before and after content independently of the current file's CONFIG block, and explicitly preserve or report CONFIG differences. Add a test for an owner value used in a CONFIG block. (evidence: .plans/20261130-130004-fleet-owner-values.md:112; skills/bootstrap-project/scripts/render.mjs:1069)
5. Keep the firstPlanTs preview write separate from renderHash writes, and test a fresh preview followed by --status. (evidence: .plans/20261130-130004-fleet-owner-values.md:111; skills/bootstrap-project/scripts/render.mjs:1166)

SHOULD FIX:
1. Require reconciliation of the merged ends-clean control flow as well as its two marker checks. (evidence: .plans/20261130-130004-fleet-owner-values.md:108)
2. Define how conflicting authorized value comments are resolved, and exclude rejected value comments from the ordinary feedback-application loop. (evidence: .plans/20261130-130004-fleet-owner-values.md:39; skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:95)

ADD THESE EDGE CASES:
- A stop after writing answers but before hand merges, commit, push, or PR-body update.
- A changed owner value represented in a CONFIG block.
- Conflicting authorized replies and an unauthorized reply for the same key.

Do not change anything the validation did not flag.
```