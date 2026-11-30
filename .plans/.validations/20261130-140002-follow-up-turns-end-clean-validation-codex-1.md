## Plan validation (codex): 20261130-140002-follow-up-turns-end-clean.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Integration shape] The plan says fixed boxes stay ticked, but the shared after-PR rule still requires a decision-sheet rebuild, and `/pr-feedback` removes questions that a fix answered. A later rebuild can therefore remove the box and change the numbers the owner uses — [reporting-rules-after-pr.md:2](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/partials/reporting-rules-after-pr.md:2), [pr-feedback/SKILL.md:117](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:117) — define how rebuilds preserve resolved boxes and their numbers, and cover both consumers.
- [Ordering] The example writes `fixed in abc1234` into the PR body before committing the fix, then calls the state check “right before” a push that still has a commit between them. The proposed rule also leaves commit, body edit and push ordering ambiguous — [plan:17](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:17), [plan:18](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:18), [AGENTS.md.tmpl:90](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/AGENTS.md.tmpl:90) — specify a sequence that obtains the actual commit SHA before using it and checks PR state immediately before the push; define what is reported if the check fails.
- [Edge cases] The proposed closing steps apply only to a turn that “changes code,” so an owner answer with no code change never reaches the instruction to tick the answered box or update the PR body — [plan:97](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:97), [plan:101](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:101) — cover answer-only turns explicitly and specify their report and PR updates.
- [Data safety] The old-data rule treats lack of evidence as proof that no fix-up is needed. A schema or commit history can be incomplete, and production may be inaccessible; omitting a necessary migration or fallback can break existing data — [plan:113](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:113) — distinguish evidence of absence from an unknown production state, and require an open decision or verification when the need cannot be established.
- [Evidence] The ticket instruction unconditionally asks for before/after pictures on “the plan’s ticket,” but the reference explicitly skips plans with no tickets and handles each ticket on the plan. A new screen or a non-screen change may also have no before/after pair — [plan:100](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:100), [skill-5-ship/SKILL.md:163](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:163) — define when evidence exists, how to handle no ticket or multiple tickets, and what to report when a pair cannot be made.
- [Project rules] The changelog step omits the required `/changelog-entry` workflow and the changelog validation command — [plan:117](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:117), [changelog.d/AGENTS.md:8](/Users/gorantubic/Workspace/claude-config/changelog.d/AGENTS.md:8) — add both to the plan and verification.

### Non-blocking concerns

- [Integration shape] The compaction rule applies the existing finding-specific shot and `items.json` workflow to every code-review finding that changes a screen, even when there is no matching browser-test finding — [auto-pipeline.sh:411](/Users/gorantubic/Workspace/claude-config/skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:411) — distinguish a new screen test from retesting an existing browser finding.
- [Verification] The proposed tests mostly match strings and do not check the conflicting rebuild behavior or the ordering of commit, body edit and state check — [plan:119](/Users/gorantubic/Workspace/claude-config/.plans/20261130-140002-follow-up-turns-end-clean.md:119) — add assertions for the rendered instructions across the relevant module combinations.

### Edge cases the plan should address

- A PR closes or merges during the turn, or the state lookup fails — avoid a push and report the local commit and any already completed remote updates accurately.
- A concurrent PR-body edit occurs after the live read — avoid silently overwriting the owner’s tick; define detection or a safe stop.
- A follow-up has no plan ticket, has several tickets, or has no usable before image — report which evidence could be posted.
- An answer-only turn closes a decision without a code commit — update the decision without inventing a fix SHA.
- Production data cannot be inspected — retain the uncertainty instead of assuming old data is absent.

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
- [ ] "How to verify" commands are real and can fail
- [ ] Release note step present (or `no-changelog` justified)

## Copy-paste to the planning agent

```text
Update the plan at .plans/20261130-140002-follow-up-turns-end-clean.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Define how decision-sheet rebuilds preserve fixed or answered boxes and their numbers, including the shared after-PR rule and /pr-feedback. Add coverage for both consumers. (evidence: skills/bootstrap-project/templates/partials/reporting-rules-after-pr.md:2; skills/bootstrap-project/templates/modules/pr-feedback/dot-claude/skills/pr-feedback/SKILL.md:117)
2. Specify the order of commit, use of its actual SHA, PR-body edit, state check and push. Put the state check immediately before the push and define the result when it fails. Correct the example. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:17; .plans/20261130-140002-follow-up-turns-end-clean.md:18)
3. Cover owner answers that require no code change: tick the answered box and update the PR body and report without inventing a fix commit. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:97; .plans/20261130-140002-follow-up-turns-end-clean.md:101)
4. Distinguish evidence that old data cannot exist from an unknown production state. When the need for a migration or fallback cannot be established, retain the uncertainty and require verification or an owner decision. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:113)
5. Define ticket evidence for no plan ticket, multiple tickets, changes without screen evidence and cases without a usable before/after pair. Follow the reference's per-ticket and skip behavior where applicable. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:100; skills/bootstrap-project/templates/core/dot-claude/skills/skill-5-ship/SKILL.md:163)
6. Use /changelog-entry for the entry and add the required changelog validation command to verification. (evidence: changelog.d/AGENTS.md:8; changelog.d/AGENTS.md:11)

SHOULD FIX:
1. Separate testing a screen changed by a code-review fix from retaking shots and updating items.json for an existing browser-test finding. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:411)
2. Add rendered-instruction assertions for sheet rebuild compatibility and commit, body-edit and state-check ordering across relevant module configurations. (evidence: .plans/20261130-140002-follow-up-turns-end-clean.md:119)

ADD THESE EDGE CASES:
- The PR closes or merges during the turn, or the state lookup fails.
- The PR body changes after its live read and before its edit.
- The plan has no ticket, multiple tickets or no usable before image.
- An answer-only turn closes a decision without a code commit.
- Production data cannot be inspected.

Do not change anything the validation did not flag.
```