# Validation round 4: 20261129-085803-pipeline-finish-step

- Claude (plan-validator): ON (APPROVE WITH CHANGES, 4 blocking, 3 should-fix, 2 edge cases)
- Codex: ON (5 blocking, 2 non-blocking)
- Regressions from round 3 edits (step a): 4, found by Claude (J1 to J4). All fixed this round.
- Coordinator note (plan 2 body order, no "Open points"): already applied in rounds 1 and 2; checked again: the plan says "under Open points" nowhere.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| J1 | Claude | REGRESSION: a fresh run never sets `RUNNING` before item 7.5 | VALID | Step 8: first sentence of item 7.5 sets `RUNNING` and `finish: started` in every run; test moved to item 7.5 |
| J2 | Claude | REGRESSION: Part 2 re-run writes a second `D<n>` line | VALID | `D<n>` ends with `(item: <sheet item text>)`; an existing line is reused |
| J3 | Claude | REGRESSION: assignee-failed line loses the item text | VALID | `- q<n>: <item text> \| <url> (assignee failed: …)` |
| J4 | Claude | REGRESSION: Decision and step give different Part 1 lists; older defect has no `F<n>` | VALID | Decision includes small older defects; id `older-<file>:<line>` |
| J5 | Claude | Resume sentence conflicts with the existing line 61 (item 5.2 on resume) | VALID | Step 7: that sentence starts with "Without a `PR: <url>` line" |
| J6 | Claude | Part 4 after a resume keeps old pictures | VALID | `## Screens` built from the `## Finish` evidence comments of the last merge |
| J7 | Claude | MERGE_HEAD path vs Part 2 rerun order | VALID | Resume: merge first, then parts in order |
| J8 | Codex | Partial Part 1 edit on resume commits a half fix | VALID | Per-item `fixed <id>` lines; unfinished items put back with `git restore --source=HEAD` and the hash check; stop on shared or new files |
| J9 | Codex | Crash between issue create and board add | VALID | `board added: D<n>` line; resume redoes the Board item |
| J10 | Codex | Crash after the merge skips the browser test | VALID | `finish part 3: merged …` line right after the merge |
| J11 | Codex | `gh issue view` read missing without tickets | INVALID | `Bash(gh issue view*)` is in the shared allow list (`render.mjs` `allow`, line 397) for every project |
| J12 | Codex | Missing policy file: "every action to the PR body" contradicts plan 1 (no policy = Needs you) | VALID | No policy action; Parts 1 and 2 do nothing, Parts 3 and 4 run |
| J13 | Claude | Edge: interactive run with no report, items gone | NOT APPLIED | The comment marker and item-text match cover the normal case; recorded as a known limit for the first run |
| J14 | Claude | Edge: crash inside `skill-5-ship` Step 6.5 after the `PR:` line | NOT APPLIED | Existing ship behavior; `same-as-ticket` then gives the ticket's Status, which is safe |
| J15 | Codex | Text-only tests; predecessors not merged | RAISED BEFORE (round 1, F27, F28) | No change |

Only Claude: J1 to J7, J13, J14. Only Codex: J8 to J12.

## Validation response

Applied J1 to J10 and J12. J11 rejected with evidence. J13, J14 not changed (known limits). J15 raised before.

## Final edits check

- Read every hunk of `diff -u pre-round-4 plan`. Each hunk does what its finding asked.
- Fixed one stale phrase: the Decision "Step 0 continues earlier work" still said "go on at its test and commit items"; it now points to the Part 1 resume of the Decision "Part 1 records its edits, each finding and its commit" (section: Decisions taken for the owner).
- Citations checked again: `skill-auto-pipeline` Resume sentence ("a resumed run that has its commit runs item 5.2"), `render.mjs` shared `gh issue view*`, `Bash(git restore*)` in the run overlay (`write_run_settings()`).
- Propagation: the `<id>` format reached Contracts, Part 1, Decisions and Tests; `finish: started` moved from item 7.6 to item 7.5 in Steps and Tests.
- Unresolved problems: none.
