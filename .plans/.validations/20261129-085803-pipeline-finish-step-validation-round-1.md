# Validation round 1: 20261129-085803-pipeline-finish-step

- Claude (plan-validator): ON (APPROVE WITH CHANGES, 1 blocking, 14 should-fix)
- Codex: ON (NEEDS REWORK, 8 blocking, 3 non-blocking)
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | both | Step 0 stops on any uncommitted file; a merge in progress (skill-5-ship Step 2 stop cases), a crashed Part 1 and never-ship files are dead ends | VALID | Decision "Step 0 continues earlier work"; Step 0 checks `MERGE_HEAD` first, a `finish part 1: started` line, the never-ship list |
| F2 | Codex | No crash recovery for the duplicate-match comment and the new evidence comments | VALID | Decision "Every comment that the skill posts has a marker and a crash line"; markers `<!-- skill-6-finish id=… -->`; contracts row |
| F3 | both | Without tickets the run has no `gh issue comment` rule (render.mjs `hasTickets`), but the duplicate match comments | VALID | `Bash(gh issue comment*)` in the "to PR" overlay; test with tickets off |
| F4 | Codex | A ticket `owner/repo#<n>` (docs/plans-dashboard.md) would be addressed in this repo | VALID | Decision "The ticket keeps its repo"; `--repo` on every command |
| F5 | Codex | Empty backend policy falls back to diet 2 routing; parent says the PR body | VALID | Decision "Empty backend route = the PR body"; step 3, step 8 |
| F6 | Codex | Step 3 checks commit and the "check changed an unchanged tree" stop are not authorized or named | VALID | Decision "Commits after the PR"; step 7 authorization; stop-state Decision lists Step 3 stops |
| F7 | Codex | PO recovery without a defined failed or cut read | VALID | Covered by F2: a failed read or 100+ comments with no hit posts nothing |
| F8 | Codex | Part 4 rebuilds the whole body and can drop owner text | PARTIALLY VALID | Plan 2 says the finish step writes the body again and has only two marked parts; Decision "The body is written again, and owner text stays": owner `##` sections are copied |
| F9 | Claude | Step 8 routing is not inside `@@IF MOD_DECISION_SHEET@@` | VALID | Step 8 says each addition is in that block |
| F10 | Claude | The example answers have the browser test off; the "off" assertion cannot fail | VALID | Tests use `webUi` for the positive side |
| F11 | Claude | Inline `@@IF@@` in steps 3 and 4 would stay as text (`renderText()` reads only own-line directives) | VALID | Note before step 1; steps say "in an `@@IF X@@` block" |
| F12 | Claude | `description:` has `opened: fix` (colon space) | VALID | Description rewritten; front matter test |
| F13 | Claude | Oscillation rule: `<mb>` undefined, false positives, misses the real loop | VALID | Decision and Part 1: compare with the fixed findings of `## Code review` |
| F14 | Claude | Part 3 status word: Step 3 stops with BLOCKED, plan said `FAILED: finish` | VALID | Stop-state Decision: Part 3 uses the skill-5-ship stop states as they are |
| F15 | Claude | Plan 4 is a script (Q2), no `--update` reader | VALID | Removed from Context, Contracts, Breaking changes, step 16 |
| F16 | Claude | `checklist.md` decision-sheet row | VALID | Step 16, Affected files, test |
| F17 | Claude | Item 8 still says "in one commit" | VALID | Step 9 |
| F18 | both | `/test-review` starts a reviewer agent; "no reviewer run" is wrong | VALID | Decision "No new code-review run" |
| F19 | Claude | `pr-feedback` sentence "they ask you to commit and push" | VALID | Step 1 |
| F20 | Claude | `gh project item-add` needs `--format json` for the item id | VALID | Step 8, verify overlay |
| F21 | Claude | Parent Part C still says `gh search issues` | VALID, not applied | Out of scope: this run may edit only parent entry 3; the plan's Decision records the choice |
| F22 | Claude | Edge: `same-as-ticket` after Step 6.5 moved the ticket | VALID | Decision "`same-as-ticket` never copies the review column" |
| F23 | Claude | Edge: own-repo backend issues with `from-pipeline` reach the next plan | VALID | Decision and step 12 (`skill-1-plan`) |
| F24 | Claude | Edge: Part 4 skips the Step 5.5 gate | VALID | Decision and Part 4 |
| F25 | Claude | Edge: browser test cannot start after the merge | VALID | Part 3: one Needs you item |
| F26 | Claude | Edge: failed assignee after a posted comment; interactive re-run posts twice | VALID | Decisions "A failed assignee keeps the comment" and the comment rule (both modes) |
| F27 | Codex | Verify plan 1 against the merged dependency | VALID | Plans 1, 2, 4, 5 now exist; Context records the names read |
| F28 | Codex | Add coverage beyond rendered text | PARTIALLY VALID | No fake `claude` harness exists; Harness constraints says so; text tests per path added |

Only Codex: F2, F4, F5, F6, F7, F8. Only Claude: F9 to F17, F19 to F26.

## Validation response

Applied F1 to F20 and F22 to F28 to the plan. F21 is outside the files this run may edit (only entry "### 3." of the parent). No owner question: each design choice is recorded under "Decisions taken for the owner".
