## Plan validation (codex): 20261217-234828-plan-lanes-app-roots.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

None.

### Non-blocking concerns

- [Bootstrap state] Step 0 runs `--rehash` before the `apps/test-worker/` Layout row is added to `AGENTS.md` in step 1. The renderer describes `--rehash` as appropriate after the answers’ effects are already in the repository files — [.plans/20261217-234828-plan-lanes-app-roots.md:71](/Users/gorantubic/Workspace/claude-config/.plans/20261217-234828-plan-lanes-app-roots.md:71), [render.mjs:1797](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/render.mjs:1797). Move the Layout row into the owner’s step 0, or document the temporary mismatch and rehash after all effects are present.
- [Open decision] The plan records an owner question about who performs step 0. Keep launch dependent on that decision and on the resulting commit being present on `origin/main` — [.plans/20261217-234828-plan-lanes-app-roots.md:30](/Users/gorantubic/Workspace/claude-config/.plans/20261217-234828-plan-lanes-app-roots.md:30).
- [Verification limit] The required `git ls-files` inventory did not complete in the read-only sandbox, so the complete set of nested `AGENTS.md` files and the tracked app-folder inventory could not be verified. A successful read-only `git ls-files --cached --others --exclude-standard AGENTS.md '*/AGENTS.md'` and `git ls-files apps` would prove them.

### Edge cases the plan should address

- A tracked app folder is added later without a footprint root — the proposed repository test should name the missing folder and fail.
- The worker page plan has moved out of `.plans/` before the owner check — retain the specified conditional check and use the regression tests as evidence.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile — tracked-file inventory not verified
- [x] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261217-234828-plan-lanes-app-roots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Put the apps/test-worker/ AGENTS.md Layout row in owner step 0 before --rehash, or document the temporary mismatch and rehash after all effects of the answers are present. (evidence: .plans/20261217-234828-plan-lanes-app-roots.md:71; skills/bootstrap-project/scripts/render.mjs:1797)
2. Make launch explicitly depend on the owner resolving who performs step 0 and on its commit being present on origin/main. (evidence: .plans/20261217-234828-plan-lanes-app-roots.md:30)
3. Verify the nested AGENTS.md inventory and tracked app folders with read-only git ls-files commands; the validation sandbox could not complete those commands. (evidence: .plans/20261217-234828-plan-lanes-app-roots.md:81)

ADD THESE EDGE CASES:
- A later tracked app folder has no footprint root: the repository test must fail and name it.
- The worker page plan has moved out of .plans/ before the owner check: retain the conditional check and use the regression tests as evidence.

Do not change anything the validation did not flag.
```