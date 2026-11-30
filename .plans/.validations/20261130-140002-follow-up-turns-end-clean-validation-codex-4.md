## Plan validation (codex): 20261130-140002-follow-up-turns-end-clean.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration shape] The follow-up rule tells a chat to run browser-test items that use the original plan’s routes and siblings, even when that plan says `None` or the follow-up changes different screens. It does not say how to identify the follow-up routes and siblings — [skill-3-test/SKILL.md:115](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:115), [plan:115](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:115) — the test can lack a route or test the wrong screen. Define the follow-up scope and which original-plan inputs to replace, and test the `None` and different-screen cases.
- [Integration shape] `/pr-feedback` commits changes, rebuilds a body and pushes through its own steps, while the plan adds only a state check and a tick-preservation bullet there — [pr-feedback/SKILL.md:92](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:92), [pr-feedback/SKILL.md:127](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:127), [plan:127](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:127) — a feedback turn can bypass the new browser test, ticket evidence, live-body read and closing sequence, or execute overlapping instructions. Specify one owner and ordering for those actions in `/pr-feedback`, including its replies.
- [Failure handling] The planned rule says a failed remote step stops later remote steps, but its unconditional report and tick instructions do not state how to record partial success or avoid claiming that an unedited PR body was updated — [plan:118](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:118), [plan:121](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:121) — a failed evidence post or body edit can leave the report and closing block inconsistent with GitHub. Add explicit report and closing behavior for each failed step, and preserve pending actions for retry.
- [Duplicate side effects] The evidence marker identifies a commit, but the plan does not define how a later retry finds and resumes the unfinished remote steps without making a new commit or using a different SHA — [plan:59](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:59), [plan:119](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:119) — a retry can post duplicate evidence or omit the remaining body update. Define retry state, reuse of the original SHA and behavior when reading comments fails.

### Non-blocking concerns

- [Concurrency] Reading the PR body again can detect a lost tick only if it was present in the body read before the edit; it cannot detect a concurrent tick overwritten between that read and the edit — [plan:62](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:62). State that limit in the rendered instruction and report an unresolved concurrent edit rather than implying all lost ticks can be recovered.
- [Verification] The render tests check selected text and order, but do not cover the failure and retry paths described in the plan — [plan:140](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:140). Add assertions for the instructions that govern those paths.
- [Not verified] The cited follow-up report and its counts were not supplied as a repository reference. The claim would need the report and its counting method to verify — [plan:9](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:9).

### Edge cases the plan should address

- The original plan has `Browser test: None`, or its routes differ from the follow-up’s changed screens — the test needs a current scope.
- A push succeeds but the first of several ticket comments fails, or the body edit fails after all comments succeed — a retry must complete only the missing work.
- Reading ticket comments fails before a retry — posting must stop rather than risk a duplicate.
- Another person edits the PR body between the live read and the edit — their changes can be overwritten.
- `/pr-feedback` handles a screen change and replies to comments — browser evidence, body updates and replies need one coordinated sequence.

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
Update the plan at .plans/20261130-140002-follow-up-turns-end-clean.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how a follow-up identifies its changed routes and siblings, including when the original Browser test section is None or names different screens. Specify which Step 2.5 inputs the follow-up replaces, and add render assertions for those instructions. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:115; .plans/20261130-140002-follow-up-turns-end-clean.md:115)
2. Integrate the closing sequence with /pr-feedback. Name one owner and order for browser testing, commits, state checks, pushing, ticket evidence, live PR body updates, comment replies, the report and the closing block; avoid duplicate actions. (evidence: skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:92; skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:127; .plans/20261130-140002-follow-up-turns-end-clean.md:127)
3. Specify how the run report and closing block record partial success after each failed push, ticket post or body edit, and retain the remaining actions without claiming they succeeded. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:118; .plans/20261130-140002-follow-up-turns-end-clean.md:121)
4. Define how a retry finds unfinished remote work, reuses the original commit SHA and skips already posted evidence. Stop if ticket comments cannot be read, and specify how the remaining PR body update resumes. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:59; .plans/20261130-140002-follow-up-turns-end-clean.md:119)

SHOULD FIX:
1. State the limit of the PR body reread: it cannot detect a concurrent tick that was added after the pre-edit read and overwritten by the edit. Specify how to report an unresolved concurrent edit. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:62)
2. Add render assertions for the failure and retry instructions. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:140)
3. Provide the follow-up report and counting method as a verifiable reference, or qualify the counts as unverified. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:9)

ADD THESE EDGE CASES:
- The original plan has Browser test: None, or its routes differ from the follow-up’s changed screens.
- A push succeeds but a ticket comment or the later PR body edit fails.
- Ticket comments cannot be read before a retry.
- Another person edits the PR body between the live read and the edit.
- /pr-feedback handles a screen change and must also reply to comments.

Do not change anything the validation did not flag.
```