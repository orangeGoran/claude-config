# Validation round 4: 20261207-210433-po-questions-sub-issues

Run: k = 2 of max 2 (`--max-rounds 2`), the last round of this run.

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `-validation-claude-4.md`
- Codex (validate-plan): ON — NEEDS REWORK — `-validation-codex-4.md`

## Regressions

- R1 (REGRESSION, from round 3 F6): the 404 guard of D9 compared every saved state id with the read's items. On a GitHub with no sub-issues, a deleted comment question or a plan that leaves `t.slugs` held the ticket out of `okReads` for good (no event, a permanent error). Found by Claude (F1 of `-validation-claude-4.md`), checked against `answerEvents()` `questions.mjs:231-253`, `planQuestions()` `:220-223`, `ticketsToRead()` `:200-216`. Fixed this round (F1 below).

## Findings

| # | Finding | Raised by | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | 404 guard too broad (R1) | Claude | VALID | see R1 | D9: new `watch.json` key `questions.subIds`; the guard checks only saved sub-issue ids of plans in `t.slugs`; Contracts, Wiring, Affected files, Step 4, two new tests (404 on every read; restart test writes the fail file before `restartMain()`) |
| F2 | Trusted-login change during a failed read gives an event from cached rows | Codex | INVALID | 4a design: `watcher.mjs:98` ("only a changed trusted list can change their states (D10, D19, D24)"), docs/plans-dashboard.md "When you add a login, its earlier answers count at once"; this plan does not change it | No change (out of scope; a change belongs to its own plan) |
| F3 | Sub-issue fields `comments`, `state`, `user`, `association`, `createdAt`, `url` not checked | Codex | VALID | plan Step 3 | Step 3 checks every field; the bad-line test covers `comments`, `state`, `user` |
| F4 | Step 1 runs a test that is expected to fail | Codex | VALID | plan Step 1 | Step 1 updates the `deepEqual` before its run |
| F5 | Cross-repo sub-issue reply read untested | Codex | VALID | plan D9 | New watcher test on the call URL (`FAKE_GH` keys comments by number only) |
| F6 | GitHub CLI/API facts not verifiable read-only | Codex, Claude | VALID (no change) | Harness constraints | Already the Open item of the first real run |
| F7 | Step 2b range is :79-113, not :79-102 | Claude | VALID | `watcher.mjs` | Reference fixed |
| F8 | Tickets-off render loses the `release coupling` "no action" text in item 5 | Claude | VALID | template `skill-6-finish/SKILL.md:104` | Step 7: item 5 names `release coupling` with no ticket, outside any `@@IF@@` |
| F9 | `release coupling` with no ticket keeps `action: open` | Claude | VALID | `decision-sheet/SKILL.md:94` | D1, Step 7, Affected files: a no-ticket `done` rule |
| F10 | Restart test: fail file must exist before `restartMain()` | Claude | VALID | `watcher-helpers.mjs:257-261` | Test text fixed |
| F11 | Step 4 must name the compared item set | Claude | VALID | — | Step 4 names the `planQuestions()` items |
| F12 | Steps 4 and 7 too big | Claude | INVALID (style) | No hard rule; each step is one file group with its scoped run | No change |

Only one validator: F1, F7-F12 (Claude); F2-F5 (Codex).

## Validation response

Accepted: F1, F3, F4, F5, F7-F11. No change: F6. Rejected: F2 (4a design, out of scope), F12 (style). Owner questions: none.

## Final edits check

Read the diff of `-pre-round-4.md` against the plan, hunk by hunk, with the three checks.

- Citations: `watcher.mjs:79-113`, `:97-101`, `questions.mjs:220`, `decision-sheet/SKILL.md:94`, `skill-6-finish/SKILL.md:104` checked against main.
- Cross-references: no step was added or renumbered.
- Propagation of `subIds`: D9, Contracts (`watch.json`), Wiring, Affected files, Step 4, Tests. Propagation of the release-coupling no-ticket rule: D1, Step 7, Affected files.
- Fixes made by this check (no validator read them): Affected files, `decision-sheet/SKILL.md` line: "the sheet's decision items do not change" contradicted the new no-ticket rule → "the sheet's kinds and its `## Decisions taken for the owner` notes do not change". Tests: the cross-repo test first claimed the answer comes from the other repo's comments; `FAKE_GH` keys comment files by issue number only, so it now checks the call URL.
- Unresolved: none.
