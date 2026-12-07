# Validation round 2 — 20261207-210433-po-questions-sub-issues

- Claude: ON (APPROVE WITH CHANGES, 0 blocking) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK, 5 blocking) — `-validation-codex-2.md`
- Regressions from round 1 edits (step a): none found; Claude N3 and N5 say two round-1 fixes (C9, C13) landed only partly — fixed below.

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | An uncertain create plus an unindexed search can create twice | VALID | D4 (3) and D5: after `sub-issue posting:` with no `posted:` line, never create again; no hit → `needs you (create result unknown: …)` |
| X2 | Codex (blocking) | Old gh lacks `subIssues` too, so the fallback is unreachable | VALID | D5 (a): `Unknown JSON field` → comment-only path with the comment rule |
| X3 | Codex (blocking) | Reused replies up to 1 h old can give an event from an old value | VALID (`apps/dashboard/AGENTS.md` "A watcher event never comes from a cached value that can be old") | D9 and step 4: no reply cache; `QUESTION_REPLY_MS` removed; edit/delete watcher test |
| X4 | Codex (blocking) | Every 404 counted as empty can drop cached questions | VALID | D9, steps 3–4: 404 = empty only with no earlier sub rows; watcher test for 404 after a good read |
| X5 | Codex (blocking) | Fallback comment tells the PO to close the ticket | VALID | D5: 4a reply line in a separate `-comment.md` body; step 8 render assert |
| N1 / X-nb1 | Claude + Codex | For-information row text shows `**For information:**` | VALID (`parseQuestion()` first-line fallback) | D2: body uses `**What:**`; Goal step 3; step 7; unit + watcher asserts |
| N2 | Claude | A pasted marker in a reply makes the real question unclear | VALID | Step 1 drops marker replies; unit case |
| N3 | Claude | Resume text and the `q<n>` rule not updated | VALID | Step 7 |
| N4 | Claude | Recovery cannot tell if a hit is linked | VALID | D4 (3): exact title match, then `gh issue view --json subIssues` |
| N5 | Claude | Sheet example "comment on #<n>"; release-coupling action end | VALID | Step 7 (example), D2 (`action: done (<url>)`); not-linked is now `needs you` (sheet rule line 205) |
| N6 | Claude | Tickets-off asserts can fail when the rule sits outside `@@IF HAS_TICKETS@@` | VALID | Step 7: rule inside the block; render checks kept |
| N7 | Claude | Comments read for sub-issues of non-members | VALID | D9 and step 4: skipped before any call |
| N8 / X-nb2 | Claude + Codex | GitHub facts not provable from the repo | VALID (already deferred) | No change: Harness constraints keep the real-run check |

Found only by Codex: X1–X5. Found only by Claude: N2–N7. Both: N1, N8.

## Validation response

All findings accepted; no owner decision needed. Round 2 is the last round (`--max-rounds 2`).

## Final edits check

- Read the round-2 hunks (`diff -u …-pre-round-2.md <plan>`) and grepped for leftovers of the removed reply cache (`QUESTION_REPLY_MS`, `repliesAt`), the old `failed (sub-issue not linked` value and the old for-information text.
- Fixed: Goal step 5 still said the watcher reads comments because of a new `updated_at` (Goal) → now "sees `comments: 1`".
- Fixed: D9 title and Reason still described the reply cache (Decisions) → now "read fresh on each ticket read".
- Fixed: Deviations line about "read only when changed" (Reference implementation) → updated.
- Fixed: Contracts `## Finish` values (Contracts) → `needs you (...)` values.
- Unresolved: none.
