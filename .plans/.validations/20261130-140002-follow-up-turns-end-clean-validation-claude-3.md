**Validation round:** 3

## Plan validation: 20261130-140002-follow-up-turns-end-clean.md

**Verdict:** APPROVE WITH CHANGES

Round-2 fixes checked against the diff (`-pre-round-2.md` → plan): all 15 decision-log rows landed (example item 9, Context §9 answer, "Change no other box", live body read moved out of the sheet block, last-bullet placement in pr-feedback Step 5, "items" wording, first-remote-write state check, failure/retry rule with SHA dedup, old-data proof levels, order test rewritten, "outside `/pr-feedback`", 085803 step 12 note, `.claude/` note, parent wait note, `/merge-parent` out-of-scope line). The changes propagated to the Goal example, Decisions, Steps and Tests consistently. One fix (row 3, the new pr-feedback order test) and one older test assertion now collide with hands-off plan 2's own tests; that is the one blocking item.

### Blocking issues

- [Scope / cross-plan tests] Two Tests assertions pin text that hands-off plan 2 (`20261129-085802`) deletes, and plan 2's own tests assert that the same text is gone. Evidence: this plan's Tests, line 138 ("The old sentence "(Changes, Verification, Code review, Open points)" is still there") and line 142 ("Step 5 has "Keep the owner's ticks" (unchanged) as its first bullet, "Replace only the part between the two markers" as its second"). `.plans/20261129-085802-pr-body-evidence-first.md:131` (step 8) replaces "(Changes, Verification, Code review, Open points)" with "(Screens, Findings, Architecture, After merge, …)"; `:128` (step 5) replaces the second Step 5 bullet; `:154` asserts pr-feedback "does not have `Replace only the part between the two markers`"; `:155` asserts `AGENTS.md` has "(Screens, Findings, Architecture, After merge". Also hands-off plan 1 (`20261129-085801-hands-off-decision-policy.md:318`, step 14) changes the text of the "Keep the owner's ticks" bullet, so a check for the unchanged bullet fails after plan 1. Why it breaks: this plan waits only for 125414 (header line 5); plan 2 waits for plan 1, so the merge order is not fixed. Whichever plan merges second gets a red `npm test` (a semantic conflict, not a git conflict that `/merge-parent` resolves), and if plan 2 merges first, Step 5 of this plan (line 126, the anchor "after "Replace only the part between the two markers …"") and Step 1 (line 111, "keep … (Changes, Verification, Code review, Open points)") have no anchor text. Fix: (a) In Tests, drop the assertion on "(Changes, Verification, Code review, Open points)"; check instead that the follow-up rule still has `--body-file <file>` and "This rule overrides". (b) For pr-feedback Step 5, check only the prefix `**Keep the owner's ticks:**` and that "Boxes a chat follow-up ticked" is the last bullet of the sheet-module Step 5 (its index is greater than the index of `**Keep the owner's ticks:**` and lower than `## Step 6`), without naming the second bullet's text. (c) In Steps 1 and 5 and in Context line 42-43, add: "If hands-off plan 2 merged first, keep its replacement text instead, and add the bullet as the last bullet of the Step 5 list."

### Non-blocking concerns

- [Edge case: answer-only turn] The answer-only state check lives in a bullet that starts "Commit by path." (line 114), and the intro says an answer-only turn "skips the checks, the commit and the push" (line 111). A model can read "the checks" as including the PR state check, or skip the whole "Commit by path" bullet, so the round-2 fix 4 can be lost in the rendered text. Suggestion: intro → "(a turn that only answers skips the tests, the lint, the commit and the push; it still runs the state check)", and split the bullet into "Commit by path." and "Right before the first remote write …". Add a Tests assertion for "still runs the state check".
- [Skill-3-test fit: scope] Step 2.5 item 3 (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:115`) runs "on the routes and siblings of the plan's **Browser test** section", and its trigger (`:109`) is "when the plan has a **Browser test** section that is not `None`". The follow-up line wants "each screen that the changed files render", also when the plan's section is `None`, and in a follow-up the plan is already in `.plans/done/`. Suggestion: in the follow-up line say "the way Step 2.5 runs it, items 1 to 6, on the changed screens (not the plan's Browser test section, also when that section is `None`)", and name the plan path `.plans/done/<plan>` for the Siblings line of the answer table (`:121`).
- [Skill-3-test fit: answer table] The HAS_TICKETS row (`skill-3-test/SKILL.md:124`) says "No, not here: `/skill-5-ship` does it. Take the before/after pairs … for each view the plan changes". In a chat follow-up `/skill-5-ship` does not run; the AGENTS.md ticket bullet posts. The "No" answer still gives the right result (no §9 post, no question), and the pairs are taken. But "for each view the plan changes" is the plan's scope, not this turn's. Suggestion: add "(here: each changed screen; the ticket step below posts them)" to the follow-up browser-test bullet. The non-ticket row (`:127`) fits as is.
- [Ordering text] The tick bullet (line 116) comes before the bullet that reads the live body (line 117). The Decisions order (line 55) is right, but a reader may tick on a stale copy. Suggestion: tick bullet starts "In the body edit below, tick …".
- [Before picture meaning] With Step 2.5, "before" is the app link (the base), not the PR before the fix. The ticket comment then compares base vs branch, which matches `skill-5-ship` Step 4 ("Before = `<base>` <hash>; after = branch …", `skill-5-ship/SKILL.md:172`). Fine; say it in one Decisions clause so a reviewer does not expect "before the fix" pictures (only a finding retake with `QA_PHASE=after` gives those).
- [Other plan's rationale] `.plans/20261130-140001-global-skills-version-and-evidence.md:39` says `evidence` matters for "a chat, a follow-up turn". After this plan, a follow-up turn in a project with `HAS_BROWSER_TEST` always answers "No", so `evidence: auto` only matters in plain chats. No conflict (140001 line 56: a caller's answer wins). Report it to the owner of 140001; do not edit it here.
- [Parent entry] Parent entry 8 (`.plans/20261127-233245-hands-off-pipeline-parent.md:202`) lists files without `pr-feedback` and `reporting-rules-after-pr.md`, which this plan edits (Affected files lines 95-96). The Context notes only the wait mismatch (line 48). Add one Context line; the parent text stays the parent owner's.

### Edge cases the plan should address

- Merge order with hands-off plans 1 and 2 (either first) — the tests and anchors must hold in both orders (blocking item above).
- An answer-only turn on a PR merged since the last turn — must still run the state check and edit no body (concern 1).
- A follow-up that changes a screen of a plan whose Browser test section was `None` — the Step 2.5 trigger would skip it (concern 2).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (AGENTS.md.tmpl:90 "and `git push`." occurs once; auto-pipeline.sh:399-413 item 10 and the last line; skill-5-ship:354; partial lines 2 and 5; pr-feedback:117-118, :129; skill-1-plan:26, :313; render.mjs:832 tag regex allows indent; allow list render.mjs:455, :458, :521)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — cross-plan test conflict with 085802 / 085801 not listed
- [x] Wiring & registration matches the code (no new wiring)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — not applicable (no endpoint)
- [x] Restart after dashboard changes respected (no dashboard file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261130-140002-follow-up-turns-end-clean.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove the Tests assertions that pin text hands-off plan 2 replaces: drop "The old sentence (Changes, Verification, Code review, Open points) is still there" (check `--body-file <file>` and "This rule overrides" instead), and in the pr-feedback test check only the prefix `**Keep the owner's ticks:**` and that "Boxes a chat follow-up ticked" is the last bullet of the sheet-module Step 5 (index after `**Keep the owner's ticks:**`, before `## Step 6`), without naming "Replace only the part between the two markers". In Steps 1 and 5 and in the Context bullets on plans 1 and 2, add: "If hands-off plan 2 merged first, keep its replacement text instead; the new bullet is still the last bullet of Step 5." (evidence: plan lines 111, 126, 138, 142; .plans/20261129-085802-pr-body-evidence-first.md:128, :131, :154, :155; .plans/20261129-085801-hands-off-decision-policy.md:318)

SHOULD FIX:
1. Make the answer-only state check impossible to skip: intro "(a turn that only answers skips the tests, the lint, the commit and the push; it still runs the state check)", split "Commit by path." from the state-check bullet, and add a test for "still runs the state check". (evidence: plan lines 111, 114)
2. In the follow-up browser-test bullet, say it runs Step 2.5 items 1 to 6 on the changed screens, also when the plan's Browser test section is `None`, and that the plan is `.plans/done/<plan>` for the Siblings answer; note that the ticket row's pairs are taken for each changed screen and posted by the ticket step below. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-3-test/SKILL.md:109, :115, :121, :124)
3. Start the tick bullet with "In the body edit below," so the tick uses the live body. (evidence: plan lines 116-117)
4. Add one Decisions clause: in a follow-up, "before" is the base on the app link, not the branch before the fix; only a finding retake gives fix-level before/after. (evidence: skill-5-ship/SKILL.md:172)
5. Add a Context line that parent entry 8 does not list pr-feedback and the after-PR partial. (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md:202)

ADD THESE EDGE CASES:
- Merge order with hands-off plans 1 and 2 (either first): tests and anchors hold.
- An answer-only turn on a PR that was merged since the last turn: state check runs, no body edit.
- A follow-up that changes a screen of a plan whose Browser test section is `None`.

Do not change anything the validation did not flag.
```
