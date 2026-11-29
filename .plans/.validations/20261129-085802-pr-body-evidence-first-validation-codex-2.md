## Plan validation (codex): 20261129-085802-pr-body-evidence-first.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Evidence] Step 1 asks the ship step to take a picture pair for every screen-visible “Done when” row, but does not specify how to obtain those pairs when the browser test did not capture them. The existing browser-test workflow captures change pairs for selected views, and taking an old-code picture may require a separate checkout and server setup (`skills/browser-usability-test/SKILL.md:164`). Step 4 currently posts existing evidence (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:182`). The new requirement can therefore leave a run unable to produce the promised evidence or lead it to use the wrong “before” state. Specify who captures each missing pair, how the old and new states are established, and what happens when a pair cannot be captured.
- [Data loss] The proposed board update edits the PR with the body file written before the PR was opened (`.plans/20261129-085802-pr-body-evidence-first.md:124`). An owner can tick or untick a decision, or another process can update the body, between PR creation and that edit. Reusing the old file can overwrite those changes. Read the current PR body after the board work, apply only the board lines, preserve both decision-sheet parts and other changes, and test that preservation.

### Non-blocking concerns

- [Verification] The final `grep` command is intended to pass with exit code 1 (`.plans/20261129-085802-pr-body-evidence-first.md:175`). Make its expected exit status explicit in the implementation’s verification report so that a successful absence check is not reported as a failed command.
- [Integration] The plan’s render tests cannot establish that an agent can build the requested body from actual run evidence or that GitHub renders it as intended (`.plans/20261129-085802-pr-body-evidence-first.md:157`). Keep the stated first-run check as an open item.

### Edge cases the plan should address

- A screen-visible “Done when” row has no captured old/new pair — define whether to capture it, report a missing picture, or block the run.
- The PR body changes while the board step runs — preserve the current body and owner checkbox state when adding board lines.
- The branch adds more than one changelog entry, or its expected entry cannot be found — define how the summary source is selected or how the run reports the ambiguity.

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
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail
- [x] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261129-085802-pr-body-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Specify who captures missing old/new picture pairs for screen-visible Done when rows, how the old and new states are established, and what the run does when a pair cannot be captured. The existing browser-test workflow describes selected views and requires old-code setup for missing pairs; ship Step 4 currently posts existing evidence. (evidence: skills/browser-usability-test/SKILL.md:164; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:182)
2. Change the board update to read the current PR body after board work and apply only its board lines, preserving both decision-sheet parts, owner checkbox changes and other body updates. Add a test for preservation. Reusing the Step 5 body file can overwrite edits made after the PR opened. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:124)

SHOULD FIX:
1. State that the verification report records exit code 1 from the final grep as a successful absence check, and exit code 2 as an error. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:175)
2. Keep the first real to-PR run and GitHub rendering check as an open item; render tests do not exercise that integration. (evidence: .plans/20261129-085802-pr-body-evidence-first.md:157)

ADD THESE EDGE CASES:
- A screen-visible Done when row has no captured old/new picture pair.
- The PR body changes while the board step runs.
- The branch adds multiple changelog entries, or the expected entry cannot be found.

Do not change anything the validation did not flag.
```