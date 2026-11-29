## Plan validation (codex): 20261129-085802-pr-body-evidence-first.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Upgrade path] `/pr-feedback` expects a `changelog-entry` marker and a `Checks and details` block when rewriting an older PR, but the current body has neither. The plan only specifies how to add a missing second sheet part, not how to find the entry or create the collapsed block for an old body — `.plans/20261129-085802-pr-body-evidence-first.md:96`, `.plans/20261129-085802-pr-body-evidence-first.md:120`, `.plans/20261129-085802-pr-body-evidence-first.md:121`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:185` — The promised upgrade path can lose or fail to rebuild the summary and sheet. Specify migration of the whole old body, including entry discovery and the no-changelog case, and test both sheet configurations.
- [Evidence loss] The plan puts “Done when” results in the collapsed block only when the project has no browser-test module. A project *with* that module can have a plan whose browser-test section is `None`; in that case Screens is also just `None`, so the results have no specified place — `.plans/20261129-085802-pr-body-evidence-first.md:46`, `.plans/20261129-085802-pr-body-evidence-first.md:107`, `.plans/20261129-085802-pr-body-evidence-first.md:116` — Include the results when the individual plan has no browser test as well, and cover that configuration.
- [Reporting] Commit mode says `## Needs you` is always `None` because a question stops the run, but the existing pipeline runs the decision sheet only in PR mode and proceeds to the commit without that gate in commit mode — `.plans/20261129-085802-pr-body-evidence-first.md:119`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:130`, `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:153` — A hand-off body can falsely claim no owner input is needed. Specify how commit mode obtains and reports open questions without asserting an unverified gate.

### Non-blocking concerns

- [Verification] Both final `grep` commands use normal grep exit semantics: no matches return exit code 1, even though the plan calls that success — `.plans/20261129-085802-pr-body-evidence-first.md:168` — State the expected exit codes and distinguish no matches from execution errors.
- [Evidence] The plan’s tests inspect rendered instructions and the CI parser, but do not exercise construction of an old-body rewrite or a no-browser-test plan within a browser-enabled project — `.plans/20261129-085802-pr-body-evidence-first.md:134` — Add focused coverage for the migration and missing-evidence cases.

### Edge cases the plan should address

- An old PR has no changelog marker, including a PR with the `no-changelog` label — the rewrite needs a reliable summary source or reason.
- A project supports browser tests but a particular plan explicitly requires none — its ticket results must remain visible in the details.
- Commit mode has unresolved owner questions — the hand-off must not report `None`.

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
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085802-pr-body-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify how /pr-feedback migrates an older PR body that has neither the changelog-entry marker nor the Checks and details block. Include entry discovery, the no-changelog case, creation of the collapsed block and both sheet configurations; add focused coverage. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:96, .plans/20261129-085802-pr-body-evidence-first.md:120, .plans/20261129-085802-pr-body-evidence-first.md:121, skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:185)
2. Preserve Done when results in the collapsed block when a project has the browser-test module but the individual plan says its browser test is None. Add coverage for that configuration. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:46, .plans/20261129-085802-pr-body-evidence-first.md:107, .plans/20261129-085802-pr-body-evidence-first.md:116)
3. Define how commit mode obtains and reports unresolved owner questions instead of asserting that a question stops the run before body creation. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:119, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:130, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:153)

SHOULD FIX:
1. State the expected grep exit codes and distinguish the successful no-match result from an execution error. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:168)

ADD THESE EDGE CASES:
- An old PR has no changelog marker, including a PR with the no-changelog label.
- A browser-enabled project has a plan whose browser-test section is None.
- Commit mode has unresolved owner questions.

Do not change anything the validation did not flag.
```