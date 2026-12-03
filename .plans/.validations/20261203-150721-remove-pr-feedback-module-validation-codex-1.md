## Plan validation (codex): 20261203-150721-remove-pr-feedback-module.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Data safety] A dangling symlink at the retired path is omitted by `plan()` because it uses `existsSync()`. The proposed symlink check receives only retired rows, so it never sees that path and the run can report nothing to upgrade rather than stop as D3 requires — `skills/bootstrap-project/scripts/render.mjs:1235`, `skills/bootstrap-project/scripts/render.mjs:1304` — detect retired-path symlinks independently of the orphan rows, and test a dangling symlink.
- [Control flow] A retired key can remain in `bootstrap.json` indefinitely when its file is already absent and the saved hash matches: the proposed early-exit condition checks `todo`, retired *files*, and the hash, but the key cleanup occurs later in `--apply` — `skills/bootstrap-project/scripts/upgrade-run.mjs:763`, `skills/bootstrap-project/scripts/upgrade-run.mjs:813` — treat the retired key itself as upgrade work before the early exit and test that case.
- [Workflow] The new owner-answer rule requires a plan edit and commit when a policy line is unticked, but the existing follow-up rule says a turn that only answers skips the commit and push — `skills/bootstrap-project/templates/core/AGENTS.md.tmpl:92`, `.plans/20261203-150721-remove-pr-feedback-module.md:116` — define the plan edit as a committed follow-up change, including the state check and push, and test an untick that needs no code change.

### Non-blocking concerns

- [Verification] The two `grep` commands deliberately return exit status 1 on success, so they cannot be used directly as passing checks and can also return no matches for reasons other than the intended assertion — `.plans/20261203-150721-remove-pr-feedback-module.md:181` — specify a check that distinguishes no matches from search errors and exits successfully only for the expected result.
- [Documentation] The fleet parent also names `/pr-feedback` in item d, which the plan does not update — `.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:51` — update that reference along with phase 4 and item f.
- [Not verified] The claim that all six registered projects have the retired key is not proven by repository files reviewed here. A read of their checked-in answer files would prove it — `.plans/20261203-150721-remove-pr-feedback-module.md:103`.

### Edge cases the plan should address

- A dangling symlink at the retired path or in its parent path — the deletion must stop before any apply.
- The retired key exists but its file is absent and the render hash is current — the key still needs removal.
- The owner unticks a policy decision without requesting a code change — the durable plan answer still needs a commit and push.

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
- [ ] Tests for logic changes respected
- [ ] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261203-150721-remove-pr-feedback-module.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Detect symlinks for retired paths independently of the orphan rows, including dangling symlinks, and add a test that the run stops before apply. plan() uses existsSync(), which omits a dangling symlink before symlinkedPath() receives the paths (evidence: skills/bootstrap-project/scripts/render.mjs:1235 and skills/bootstrap-project/scripts/render.mjs:1304).
2. Treat the presence of a retired module key as upgrade work before the early exit, even when its file is absent and the saved hash matches. Add a test that the run removes the key (evidence: skills/bootstrap-project/scripts/upgrade-run.mjs:763 and skills/bootstrap-project/scripts/upgrade-run.mjs:813).
3. Make the owner-answer plan edit a committed and pushed follow-up even when an untick needs no code change. Resolve the existing answer-only exception and specify the state check and test for this case (evidence: skills/bootstrap-project/templates/core/AGENTS.md.tmpl:92 and .plans/20261203-150721-remove-pr-feedback-module.md:116).

SHOULD FIX:
1. Replace or specify the no-match verification checks so they distinguish search errors and exit successfully only when no forbidden references remain (evidence: .plans/20261203-150721-remove-pr-feedback-module.md:181).
2. Update the remaining /pr-feedback reference in item d of the fleet parent (evidence: .plans/20261124-123512-bootstrap-fleet-upgrade-parent.md:51).
3. Qualify or verify the claim that all six registered projects have the retired key (evidence: .plans/20261203-150721-remove-pr-feedback-module.md:103).

ADD THESE EDGE CASES:
- A dangling symlink at the retired file or in a parent path.
- A retired key with no retired file and a current render hash.
- An owner untick that needs a durable plan answer but no code change.

Do not change anything the validation did not flag.
```