**Validation round:** 4

## Plan validation: 20261129-085802-pr-body-evidence-first.md

**Verdict:** APPROVE WITH CHANGES

The round 3 fixes hold. I checked them against the templates, the test helpers, render.mjs, the CI workflow and the dashboard `splitPrBody()`. Each named test assertion passes after the steps and fails before them. The exception is one negative assertion that cannot fail (NB3). I found no blocking issue. The four findings below are small wording gaps.

### Blocking issues

None.

### Non-blocking concerns

- [Steps / switches] Step 4 (commit mode item 1) has an inline `@@IFNOT MOD_CHANGELOG@@` and no `@@IF MOD_CHANGELOG@@` around "the changelog entry of the Document phase, copied as Step 5 says". It also does not cover the case where the Document phase decided that no entry is needed. Commit mode opens no PR, so no `no-changelog` label exists, and Step 5's "the reason of Step 3.5" has no source. Evidence: plan line 126. In skill-auto-pipeline/SKILL.md:127-129, the Document phase writes the entry or "writes that in the Timeline". In skill-5-ship/SKILL.md:154, only Step 6 adds the label. The Step 2 whole-line rule (plan line 123) covers step 4, so the implementer will split the lines. Suggestion: name both switches for the Summary part of commit mode. Add: "no entry: `No changelog entry: <the reason from the Timeline>`, then at most 2 sentences".
- [Steps] Step 3, the new Step 6.5 item 7, starts with "When items 1 to 6 noted a line". The "the owner decides" case is not a numbered item: it is the `Refs #<n>` bullet of the `@@IF HAS_REVIEW_GATE@@` preamble (skill-5-ship/SKILL.md:317). Read word for word, item 7 skips the one case that the plan turns into a manual step. Evidence: plan line 125. Suggestion: "When this step noted a line for `## After merge`".
- [Tests] The commit-mode test asserts "no `a question stops the run before this item`". That text is not in skill-auto-pipeline/SKILL.md now (lines 164-181), so the assertion passes with or without the step. It guards a wording that was rejected earlier, which is fine. But the test's "fails without" claim rests only on `never write that a sheet checked it`. Evidence: plan line 149. Suggestion: keep the assertion, and note that the positive phrase pins the step.
- [Steps] The `Checks:` line (plan line 120) takes its counts from "the sheet's 'Checked by machines' lines". The plan does not say which sheet line counts as failed or skipped. The sheet uses ✅, 🔴 and ⏭ (decision-sheet/SKILL.md:135-160, for example `⏭ Browser test: none`). A ⏭ for a plan whose Browser test section is `None` is not a skipped check, but the writer can count it as one. Suggestion: add one clause: a 🔴 line is a failure, and a ⏭ line counts as skipped only when the check had to run.

### Edge cases the plan should address

- Commit mode with diet 2 `D<n>` defects (cross-repo-defect-tickets plan, line 202: commit mode writes `ticket: would open in <repo>` and opens no ticket). The commit-mode body has no place for them. One `open` line per `D<n>` under `## Findings` would keep them visible.
- `## Findings` lines use `F<n>` from the verify loop. Browser-test findings (skill-3-test Step 2.5) have no `F` number. The plan should say how to number them (for example `B<n>`, or the next free `F<n>`), so pr-feedback can match them in a later round.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Checked: skill-5-ship Step 2 sentence (line 125), Step 4 items 1 and 4 (175, 182), Sections block (201-266), Step 5.5 rows b, c, d and line 281, Step 6.5 "Open points" lines 317, 324 and 326. Also checked: skill-auto-pipeline lines 80 and 166, pr-feedback lines 54, 118, 124 and 130, decision-sheet Step 1 lines 54 and 57, AGENTS.md.tmpl line 85, the decision-sheet.yml script (lines 46-61), `splitPrBody()` (app.js:1979-1989), the render.mjs vars (675-696) and the directive regex (732), and the contracts.md whole-line rule (161). The "Fixed names" sheet row and the decision-sheet old-sheet read come from plan 1 (step 15 and step 5), and the `Waits for` line covers them.
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done). No other template reads `Open points`, `## Browser test` or the ticket lines from the PR body. The one other hit, skill-3-test:133, is about the test summary, not the body.
- [x] Wiring & registration matches the code (no new file, no new var; all named vars are in render.mjs `vars`)
- [x] Scope stays inside the goal; no open decision is taken silently. The owner inputs of 2026-11-29 replace the order of parent entry 2. The parent drift was reported in round 1 (F12).
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (n/a: no endpoint)
- [x] Restart after dashboard changes respected (no apps/dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (only templates change)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; text contracts listed)
- [x] "How to verify" commands are real and can fail. `npm test` covers test/*.test.mjs. `.claude/scripts/changelog-validate.mjs` exists, and `bootstrap-project` is a valid scope there (no scope list). The two greps print nothing only after steps 3, 5, 7 and 8.

Notes on the test checks (bootstrap.example.json: role `backend` and an empty appUrl, so `bootstrapRepo()` has no browser test; tickets and board are on, staging is empty, so there is no review gate; changelog, decision-sheet and test-review are on; `CHANGELOG_SUMMARY` is true):
- The order test, the Needs-you-inside-part-1 test and the em-dash test (webUi, `between(ship, 'Sections:', '## Step 5.5')`): the heading regexes match only the section lines. `<!-- decision-sheet:start v1 -->` is not a prefix match of the `part=2` marker. They pass after Step 2 and fail on the current block (`## Plan`, `## Browser test`, `## Open points`).
- The CI test: the `run: |` script with the 10-space indent removed is valid bash (the continuation line keeps 2 spaces). The sed range stops at each end marker, so cases a to d give exit 0, 1, 1 and 0. With two ticked boxes, `done_n` prints `All 2 decision(s) ticked.`.
- The Step 6.5 test: item 7 is outside `@@IF HAS_REVIEW_GATE@@`, so it renders with `bootstrapRepo()`.
- The existing tests at lines 1007, 1020 and 1266 keep their text (Step 6.5 bullets, the IFNOT review-gate line, the Step 5 rebuild paragraphs).

```
Update the plan at .plans/20261129-085802-pr-body-evidence-first.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Step 4 (commit mode item 1), put the changelog part of `## Summary` inside `@@IF MOD_CHANGELOG@@` (whole-line), next to the `@@IFNOT MOD_CHANGELOG@@` part. Add the case where the Document phase decided no entry is needed: `No changelog entry: <the reason from the Timeline>`, then at most 2 sentences (commit mode has no PR, so it has no no-changelog label). (evidence: skill-auto-pipeline/SKILL.md:127-129, skill-5-ship/SKILL.md:154)
2. In Step 3, the new Step 6.5 item 7: replace "When items 1 to 6 noted a line" with "When this step noted a line for `## After merge`". The "the owner decides" case is in the review-gate bullets, not in items 1 to 6. (evidence: skill-5-ship/SKILL.md:317)
3. In the Checks-line bullet of Step 2, say which sheet lines count: a 🔴 line of "Checked by machines" is a failure, and a ⏭ line counts as skipped only when the check had to run (a plan with Browser test `None` is not a skip). (evidence: decision-sheet/SKILL.md:135-160)
4. In the Tests bullet "Older body and commit-mode questions", note that "no `a question stops the run before this item`" passes before and after the change, and that `never write that a sheet checked it` is the assertion that pins Step 4. (evidence: skill-auto-pipeline/SKILL.md:164-181)

ADD THESE EDGE CASES:
- Commit mode with diet 2 `D<n>` defects (no ticket is opened in commit mode): one `open` line per `D<n>` under `## Findings`.
- Browser-test findings have no `F<n>` number: say how `## Findings` numbers them, so `/pr-feedback` can match them in a later round.

Do not change anything the validation did not flag.
```
