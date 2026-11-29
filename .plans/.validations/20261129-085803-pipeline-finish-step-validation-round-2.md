# Validation round 2: 20261129-085803-pipeline-finish-step

- Claude (plan-validator): ON (APPROVE WITH CHANGES, 3 blocking, 8 should-fix)
- Codex: ON (4 blocking, 2 non-blocking)
- Regressions from round 1 edits (step a): 0. The round 1 hunks were read again; the citations (`renderText()`, `skill-5-ship` Step 1 item 2, Step 3, Step 5.5) hold. The new findings are gaps in round 1 fixes, not breaks of correct text.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| G1 | Claude | `PR OPEN` stays during the finish step: `is_final_status()` treats it as final (no ENDED/Resume on a crash), the watcher notifies too early and not at the end; a merge during the step loses the push | VALID (checked `auto-pipeline.sh` `is_final_status()`) | Decision "sets `RUNNING`, and `PR OPEN` again"; item 7.6; PR state read before push; Breaking changes |
| G2 | Claude | Part 1 list from raw `deferred` lines can fix an oscillation that verify escalated (Q1), and ignores unticks | VALID | Decision "The Part 1 list comes from the sheet"; Part 1 list |
| G3 | Claude | Part 4 rewrite drops pictures when no Step 4 ran this session; gate only after a rerun | VALID | Copy `## Screens` from the live body; gate on every body |
| G4 | Codex | Crash between the fix commit and the done line repeats the round | VALID | `finish part 1: committed` line; results written before the commit |
| G5 | Codex | Failed duplicate search creates an issue | VALID | Decision "A failed duplicate check creates nothing"; step 8 |
| G6 | both | Evidence id has no merge revision; `q<n>` is an ordinal | VALID | Id with `<short merge hash>`; `q<n>` fixed by item text in `## Finish` |
| G7 | Codex | Resumed Part 1 cannot tell its own edits from unrelated edits | VALID | `finish part 1: edit <path> <hash>` lines; Step 0 stops on other files |
| G8 | Claude | Example contradicts `same-as-ticket` decision | VALID | Example and Decision say: works only when the ship did not move the ticket |
| G9 | Claude | Board item-edit needs field-list/view of the policy board; no word when `HAS_BOARD` is false | VALID | Step 8 names both reads and an `@@IFNOT HAS_BOARD@@` line |
| G10 | Claude | Step 3 lint after Part 1 can stop "check changed an unchanged tree" | VALID | Decision "Part 1 runs the Step 3 lint too"; Part 1 |
| G11 | Claude | "Reply with A or B" with several questions; phase 4 wants "1A" | VALID | `<n>A or <n>B` |
| G12 | Claude | Three Step 0 stops without unattended stop states | VALID | Stop states named |
| G13 | Claude | `verify.mjs` `manual-only` misses `skill-6-finish` | VALID | Step 15, test, Breaking changes |
| G14 | Claude | Plan 2 says never add a section at the end | VALID | Owner sections go before the `Checks:` line |
| G15 | Claude | `skill-1-plan`, `checklist.md` not in the parent entry 3 file list | VALID | Parent entry 3 Files updated (the one parent entry this run may edit) |
| G16 | Codex | Dependencies not merged; verify against the merged code | RAISED BEFORE (round 1, F27) | No change |
| G17 | Codex | Text-only tests | RAISED BEFORE (round 1, F28) | No change |

Only Claude: G1 to G3, G8 to G15. Only Codex: G4, G5, G7.

## Validation response

Applied G1 to G15. G16 and G17 raised before with no new evidence.
