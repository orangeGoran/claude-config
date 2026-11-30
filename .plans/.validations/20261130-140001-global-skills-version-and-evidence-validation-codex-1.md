## Plan validation (codex): 20261130-140001-global-skills-version-and-evidence.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration shape] Step 3a is placed after conflict resolution, but Step 3 still requires each conflicted file to have no conflict markers before it can finish. A version conflict deferred to Step 3a therefore cannot pass Step 3; the lockfile install may also encounter unresolved markers. — `.plans/20261130-140001-global-skills-version-and-evidence.md:100`, `skills/merge-parent/SKILL.md:50`, `skills/merge-parent/SKILL.md:60` — Define the order for resolving version hunks and lockfiles, including mixed version and non-version conflicts, before checking markers or installing.
- [Version handling] The plan omits the reference’s invalid-file and unsafe-path stops, and does not say what to do when a version conflict occurs in a keep case. It also asks the skill to edit arbitrary non-`package.json` files without identifying their version field or a safe edit method. — `.plans/20261130-140001-global-skills-version-and-evidence.md:100`, `.plans/20261129-085804-keep-auto-prs-updated.md:156`, `.plans/20261129-085804-keep-auto-prs-updated.md:157`, `.plans/20261129-085804-keep-auto-prs-updated.md:180` — Specify safe path validation, parse and missing-base handling, keep-with-conflict behavior, and an unambiguous supported format or stop condition for other files.
- [Duplicate side effects] The plan says the pipeline’s “No” answer wins, but its actual section 9 edit says `"auto": no question` without preserving that precedence. The pipeline already supplies a “No” and the ship step posts evidence later, so an auto profile can cause an early or duplicate public comment. — `.plans/20261130-140001-global-skills-version-and-evidence.md:38`, `.plans/20261130-140001-global-skills-version-and-evidence.md:107`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:124` — Put explicit run-level answers and refusals ahead of the profile setting in the skill instructions and cover them in verification.
- [Changelog rule] The plan proposes checking the new entry without `--base` and does not require `/changelog-entry`; the folder rules require that skill and a passing base-relative check. — `.plans/20261130-140001-global-skills-version-and-evidence.md:109`, `changelog.d/AGENTS.md:7` — Require `/changelog-entry` and `node .claude/scripts/changelog-validate.mjs --base origin/main`.
- [Verification] The manual dry run invokes a skill that fetches and pushes, but the plan does not provide the temporary remote and PR context it needs or prohibit a push outside the fixture. As written, the proposed verification is not a reproducible isolated check. — `.plans/20261130-140001-global-skills-version-and-evidence.md:132`, `skills/merge-parent/SKILL.md:42`, `skills/merge-parent/SKILL.md:74` — Specify a fully isolated temporary repository and local remote, or replace it with a safe, reproducible check of the merge behavior.

### Non-blocking concerns

- [Evidence posting] The plan does not define retry behavior after a comment is posted but its read-back fails. A later attempt could post the same evidence again. — `skills/browser-usability-test/SKILL.md:185` — Record the comment identity before verification and reuse it on retry.
- [Tests] The profile tests do not check that `resolve` exposes the default and explicit value, or that setting `"ask"` reverses `"auto"`. — `.plans/20261130-140001-global-skills-version-and-evidence.md:113` — Add those observable CLI cases.
- [Reference accuracy] The cited plan 4 helpers are planned, not implemented; their behavior cannot yet be verified in code. — `.plans/20261130-140001-global-skills-version-and-evidence.md:45` — Keep the reference identified as a plan and compare against its implementation when it lands.

### Edge cases the plan should address

- A version conflict alongside unrelated changes in the same file — both sides’ non-version changes must survive.
- A missing or malformed version file on any merge side, and a version added independently on both sides — the skill needs a deterministic stop.
- A lockfile without one of the named fields — do not create an invalid or unintended field.
- A run with open findings that are never fixed, or an explicit “do not post” answer — automatic evidence must not be sent.
- A successful upload followed by a failed verification or resumed session — avoid posting the comment twice.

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
- [ ] "How to verify" commands are real and can fail
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-140001-global-skills-version-and-evidence.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define the order for resolving version hunks and lockfiles, including mixed version and non-version conflicts, before checking conflict markers or running an install. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:100; skills/merge-parent/SKILL.md:50; skills/merge-parent/SKILL.md:60)
2. Specify safe VERSION_FILE path validation, malformed and missing-version handling, and what happens when a version conflict occurs in a keep case. Limit non-package.json edits to formats with an unambiguous safe edit, and stop otherwise. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:100; .plans/20261129-085804-keep-auto-prs-updated.md:156; .plans/20261129-085804-keep-auto-prs-updated.md:157; .plans/20261129-085804-keep-auto-prs-updated.md:180)
3. State in the section 9 edit that explicit run-level answers, including the pipeline’s “No,” take precedence over evidence: auto. Add verification for this precedence. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:38; .plans/20261130-140001-global-skills-version-and-evidence.md:107; skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:124)
4. Require /changelog-entry and a passing node .claude/scripts/changelog-validate.mjs --base origin/main check for the new entry. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:109; changelog.d/AGENTS.md:7)
5. Make the manual merge verification reproducible and isolated, including a temporary local remote and the context required by the skill, or replace it with a safe reproducible check. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:132; skills/merge-parent/SKILL.md:42; skills/merge-parent/SKILL.md:74)

SHOULD FIX:
1. Define how a resumed evidence upload reuses a posted comment when read-back fails. (evidence: skills/browser-usability-test/SKILL.md:185)
2. Test resolve output for default and explicit evidence values, and test changing auto back to ask. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:113)
3. Identify the plan 4 helpers as planned behavior and compare against their implementation when it lands. (evidence: .plans/20261130-140001-global-skills-version-and-evidence.md:45)

ADD THESE EDGE CASES:
- A version conflict alongside unrelated changes in the same file.
- Missing or malformed version files on any side, and independent first versions on both sides.
- A lockfile missing one of the named version fields.
- Open findings that remain unresolved, and an explicit refusal to post.
- Successful upload followed by failed verification or a resumed session.

Do not change anything the validation did not flag.
```