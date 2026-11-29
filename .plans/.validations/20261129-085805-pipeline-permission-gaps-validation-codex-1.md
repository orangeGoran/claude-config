## Plan validation (codex): 20261129-085805-pipeline-permission-gaps.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Security] The proposed `Bash(git -C <path> <verb>*)` rules are described as read-only, but permit write-capable options such as `git -C <path> log --output=<file>` and commands that invoke external diff helpers. The new shared `Bash(git grep*)` rule also allows options beyond the observed search command. The tests check different verbs, not dangerous options on allowed verbs — [.plans/20261129-085805-pipeline-permission-gaps.md:64](.plans/20261129-085805-pipeline-permission-gaps.md:64), [.plans/20261129-085805-pipeline-permission-gaps.md:143](.plans/20261129-085805-pipeline-permission-gaps.md:143) — This grants broader execution or write access in every upgraded project — Narrow the permitted command shapes and test write-capable and external-command options.
- [Security] The push allow rules and four guards permit `git push origin auto/another-plan`: it has one branch word, no refspec, and no `+`. The plan promises a run may push its own `auto/<slug>` branch, but does not bind the rule to that slug — [.plans/20261129-085805-pipeline-permission-gaps.md:68](.plans/20261129-085805-pipeline-permission-gaps.md:68), [auto-pipeline.sh:8](skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:8) — A run or follow-up chat could push another plan’s branch without approval — Generate an exact current-branch permission and test another `auto/*` branch, refspecs and extra arguments.
- [Security] `runOverlay()` accepts any nonempty `permissions.deny` array as proof that an overlay contains the four push guards — [.plans/20261129-085805-pipeline-permission-gaps.md:148](.plans/20261129-085805-pipeline-permission-gaps.md:148) — A partial, malformed or independently created overlay can supply a push allow without the intended guards, and the dashboard will pass it to Claude — Validate the complete expected guard set and rule types before importing any overlay permissions; test missing, partial and malformed guards.
- [Integration] The browser-test rules are added to `RUN_EXTRA_ALLOW` in the rendered CONFIG block, but upgrades preserve an existing project’s CONFIG block — [.plans/20261129-085805-pipeline-permission-gaps.md:140](.plans/20261129-085805-pipeline-permission-gaps.md:140), [render.mjs:925](skills/bootstrap-project/scripts/render.mjs:925), [render.mjs:969](skills/bootstrap-project/scripts/render.mjs:969) — Existing projects can upgrade without receiving the new `lsof` rules, leaving the reported permission gap open — Specify how upgrades merge these rules into a kept CONFIG and add an upgrade test that starts with an existing block.

### Non-blocking concerns

- [Documentation] The proposed contracts text says the overlay covers sibling checkouts “and their submodules,” but the implementation step enumerates submodules only from the main checkout’s `.gitmodules` for the main checkout and worktree — [.plans/20261129-085805-pipeline-permission-gaps.md:141](.plans/20261129-085805-pipeline-permission-gaps.md:141), [.plans/20261129-085805-pipeline-permission-gaps.md:151](.plans/20261129-085805-pipeline-permission-gaps.md:151) — Align the documented scope and implementation.
- [Verification] The tests use the launcher’s `rule_matches()` and a fake Claude; they cannot establish that Claude Code applies these allow and deny patterns as intended — [.plans/20261129-085805-pipeline-permission-gaps.md:181](.plans/20261129-085805-pipeline-permission-gaps.md:181) — Keep this limitation explicit and specify a controlled check of both permitted and refused commands after upgrade.
- [References] The plan depends on several predecessor changes that are not yet present in the checked-out code; their final names and integration cannot be verified until they merge — [.plans/20261129-085805-pipeline-permission-gaps.md:30](.plans/20261129-085805-pipeline-permission-gaps.md:30) — Recheck those references against the merged predecessors before implementation.

### Edge cases the plan should address

- An overlay with one guard missing, an empty guard list, non-string entries or invalid JSON — It must not grant write permissions without the complete guard set.
- An allowed Git verb with an output-file or external-helper option — A verb prefix alone does not establish read-only behavior.
- A push to a different `auto/*` branch — It must not inherit the current run’s push permission.
- An upgraded project with a kept CONFIG block — Its browser-test permissions must receive the new rules.
- A sibling checkout with its own submodule — The documented scope and generated rules must agree.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code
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
Update the plan at .plans/20261129-085805-pipeline-permission-gaps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Narrow the proposed Git permissions to command shapes that cannot write files or invoke external helpers, and add negative tests for dangerous options on allowed verbs. A verb prefix such as log* is not inherently read-only. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:64 and :143)
2. Bind the push permission to the current run's exact auto/<slug> branch, and test a different auto/* branch, refspecs and extra arguments. The four proposed guards still allow a push to another plan's branch. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:68; skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:8)
3. Require the complete expected push-guard set and valid string rule types before importing an overlay into a chat. Test empty, partial, malformed and invalid overlays. A nonempty deny array alone does not establish that the guards exist. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:148)
4. Specify how an upgrade adds the browser-test lsof rules when the project's existing CONFIG block is kept, and add an upgrade test with an existing block. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:140; skills/bootstrap-project/scripts/render.mjs:925 and :969)

SHOULD FIX:
1. Align the contracts text and implementation on whether sibling checkouts' own submodules receive rules. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:141 and :151)
2. Specify a controlled post-upgrade check of both permitted and refused commands in Claude Code; the launcher matcher and fake Claude do not prove actual permission behavior. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:181)
3. Recheck the named predecessor changes and their final integration after they merge. (evidence: .plans/20261129-085805-pipeline-permission-gaps.md:30)

ADD THESE EDGE CASES:
- An overlay with a missing guard, an empty deny list, non-string entries or invalid JSON.
- An allowed Git verb with an output-file or external-helper option.
- A push to a different auto/* branch.
- An upgrade that preserves an existing CONFIG block.
- A sibling checkout that has its own submodule.

Do not change anything the validation did not flag.
```