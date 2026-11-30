# Validation round 2: 20261130-140002-follow-up-turns-end-clean

- Claude: ON (APPROVE WITH CHANGES), report `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK), report `-validation-codex-2.md`
- Regressions from round 1: 2 (both raised by Claude, both fixed this round): R1 "Change no other line" contradicted the body-update step (round-1 fix 18); R2 the new pr-feedback Step 5 bullet moved the bullet that hands-off plan 2 replaces by position (round-1 fix 2).

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| 1 | The browser-usability-test §9 upload question is not answered; with 140001 `evidence: auto` the ticket gets two comments | Claude | VALID | Browser test runs as skill-3-test Step 2.5 with its answer table ("No, not here"); Context corrected |
| 2 | "Change no other line" vs the body update (R1) | Claude, Codex | VALID | Tick step: "Change no other box"; live read moved to the body step (outside the sheet block), which updates the sections the turn made wrong and keeps every other line and tick |
| 3 | pr-feedback new bullet shifts hands-off plan 2's "second bullet" (R2) | Claude | VALID | New bullet is the last bullet of Step 5; test checks the order; "items" not "questions" |
| 4 | Answer-only turn edits the body with no state check | Claude, Codex | VALID | State check right before the first remote write (push, or the body edit for an answer-only turn); example item 9 |
| 5 | No "before" capture defined for a follow-up | Codex, Claude | VALID | skill-3-test Step 2.5: old code on the app link is before, this tree is after |
| 6 | Failure and retry of push, post, body edit; duplicate ticket comments | Codex | VALID | A failed remote step stops the later ones; Done/Open lines; ticket comment carries the SHA, a retry reads the comments first |
| 7 | Old data: schema history or commit is not proof of presence | Codex | VALID | Proof of presence = read-only query or a released version that wrote the shape; history alone = unknown → owner question with option A a safe read-only fallback |
| 8 | Order test "tests before state check" cannot fail | Claude | VALID | Order test now covers the new lines only |
| 9 | Partial sentence also renders in pr-feedback, which rebuilds | Claude | VALID | "A chat follow-up outside `/pr-feedback`" |
| 10 | Hands-off plan 3 step 12 edits the same skill-1-plan anchor | Claude | VALID | Context note (merge conflict resolved by `/merge-parent`) |
| 11 | This repo's own `.claude/` copies | Claude | VALID | Breaking changes note |
| 12 | Parent entry names 230103, plan waits for 125414 | Claude, Codex | VALID (no conflict) | Context note; the parent text is the parent owner's |
| 13 | `/merge-parent` pushes with no state check (P10) | Claude | VALID, out of scope | Out of scope line; reported as an open item for the global-skills plan |
| 14 | A browser test or upload that cannot run must not be reported as checked | Codex | VALID | "It cannot run: say so on the Done and Open lines" |
| 15 | Render tests cannot prove a chat obeys the text | Codex | VALID (already stated) | Harness constraints keep it |

## Validation response

All findings applied, except 13 (another plan's file) and 12 (parent text).
