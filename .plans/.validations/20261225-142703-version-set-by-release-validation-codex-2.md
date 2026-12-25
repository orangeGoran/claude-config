## Plan validation (codex): 20261225-142703-version-set-by-release.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Wiring] The `/merge-parent` step does not say to pass `by` into `targetVersion()`. `versionPlan()` currently calls `targetVersion(v)` without it, so the proposed default remains `pr` and can calculate a new version instead of taking the parent’s version — [merge-parent.mjs:91](/Users/gorantubic/Workspace/claude-config/skills/merge-parent/merge-parent.mjs:91), [plan:120](/Users/gorantubic/Workspace/claude-config/.plans/20261225-142703-version-set-by-release.md:120) — explicitly pass the mode returned by `fieldsAt()` to `targetVersion()` in `versionPlan()`, including calls made for unpushed merges.

- [Edge case] The plan keeps the existing early returns ahead of release-mode version validation. For example, when the branch version equals the merge base, a missing or malformed parent version returns `keep` before the proposed error check; the plan’s test also says a parent with no version or an invalid version must error — [pr-update.mjs:43](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/pr-update.mjs:43), [plan:115](/Users/gorantubic/Workspace/claude-config/.plans/20261225-142703-version-set-by-release.md:115), [plan:132](/Users/gorantubic/Workspace/claude-config/.plans/20261225-142703-version-set-by-release.md:132) — define and test the order for missing and malformed parent versions in release mode while preserving the default-mode behavior.

- [Data safety] The answers reader treats an object with no `changelog.versionBy` as `pr`, but does not distinguish an absent `changelog` field from a malformed one such as `"changelog": null` or a list. The renderer rejects a null changelog object, while the plan says damaged answers must stop the merge; falling back to `pr` can invent a version — [render.mjs:247](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/scripts/render.mjs:247), [plan:114](/Users/gorantubic/Workspace/claude-config/.plans/20261225-142703-version-set-by-release.md:114) — validate the shape of a present `changelog` value and test malformed values in both merge paths.

### Non-blocking concerns

- [Documentation] The ship template says the version file changes on every PR, which will be inaccurate in release mode — [skill-5-ship/SKILL.md:63](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:63) — make that explanation mode-aware.
- [Documentation] The renderer accepts version files beyond `package.json`, while both merge paths stop on other formats — [contracts.md:289](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/references/contracts.md:289), [pr-update.mjs:77](/Users/gorantubic/Workspace/claude-config/apps/dashboard/core/pr-update.mjs:77) — state this limitation in the updated contract and user-facing documentation.

### Edge cases the plan should address

- A parent with a missing or malformed version when the branch has not changed its version — the early keep branch currently bypasses the intended error.
- A present but malformed `changelog` object in the parent’s answers — it must not silently select the PR version rule.
- An unpushed merge reviewed on a second `/merge-parent` run — its version decision must use the mode from that merge’s parent.

### Checklist

- [ ] All referenced files, functions and types exist, and each call would compile
- [ ] Reference implementation mirrored, deviations justified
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
- [x] “How to verify” commands are real and can fail, and each has an allow rule for a headless run
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261225-142703-version-set-by-release.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Explicitly pass the mode returned by fieldsAt() into targetVersion() in versionPlan(), including the decisions for unpushed merges. Otherwise its default remains "pr" and can invent a version in release mode. (evidence: skills/merge-parent/merge-parent.mjs:91; .plans/20261225-142703-version-set-by-release.md:120)
2. Define and test the ordering of release-mode validation and the existing keep rules. A missing or malformed parent version must meet the plan's stated error behavior even when the branch version equals the merge base; preserve default-mode behavior. (evidence: apps/dashboard/core/pr-update.mjs:43; .plans/20261225-142703-version-set-by-release.md:115; .plans/20261225-142703-version-set-by-release.md:132)
3. Specify that a present changelog value must be an object before a missing versionBy can default to "pr". Test malformed values such as null and a list in both merge paths so damaged answers do not select the PR rule. (evidence: skills/bootstrap-project/scripts/render.mjs:247; .plans/20261225-142703-version-set-by-release.md:114)

SHOULD FIX:
1. Make the ship template's explanation that the version file changes on every PR accurate in release mode. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:63)
2. Document that the merge automation stops for version files other than package.json, even though the bootstrap answer can name other formats. (evidence: skills/bootstrap-project/references/contracts.md:289; apps/dashboard/core/pr-update.mjs:77)

ADD THESE EDGE CASES:
- A parent has a missing or malformed version while the branch version equals the merge base.
- The parent answers contain a present but malformed changelog value.
- A second /merge-parent run examines an unpushed merge using the mode from that merge's parent.

Do not change anything the validation did not flag.
```