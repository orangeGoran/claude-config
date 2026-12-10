# Validation round 2: 20261210-102315-smaller-session-start

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-2.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1: none found in the round-1 hunks (citations, cross-references and propagation checked; the validator confirmed the consumer list, the allowed commands, the 16,000-byte budget and the name-collision rule)
- Raised before: 0 (F14 of round 1 was not raised again)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| G1 | Codex (blocking) | `--start` counts compaction `init` streams as sessions | VALID (`parseLog()` `comp` state) | Step 12 excludes compaction streams; fixture with a compaction between sessions |
| G2 | Codex (blocking) | Changelog validate command missing from How to verify | VALID (`changelog.d/AGENTS.md`) | Added `node .claude/scripts/changelog-validate.mjs --base origin/main` |
| G3 | Codex + Claude | "No text lost" claims every line; baseline `origin/main` unstable | VALID | Renamed to anchor check; counts written into the test |
| G4 | Codex | First assistant line without usage | VALID | `unavailable` row, left out of the average |
| G5 | Claude (blocking) | Unattended upgrade may write only `merged/<n>` files, cannot create `docs/code-conventions.md` | VALID (`unattended.md`, `upgrade-run.mjs`) | Unattended keeps the section + `impact.changes` line; move only in the interactive upgrade; decision, step 15 and After merge updated |
| G6 | Claude (blocking) | Existing asserts must change (cut texts, consumer sentences, second follow-up helper, compaction sentence, compact-hooks env asserts) | VALID | Tests section lists each one; `CHAIN_FNS` gets `lean_start`; temp `HOME` |
| G7 | Claude | `pipelineOf()` order | VALID | Old section order |
| G8 | Claude | Split headings unclear | VALID | Step 8 names the heading of each file |
| G9 | Claude | Keep "`## Unit-suite runs`" text next to the file name | VALID | Steps 5, 6 and the anchor test |
| G10 | Claude | Parent items 13 and 15 have plan files now | VALID | Breaking changes names both files and their shared files |
| G11 | Claude | `decision-sheet/SKILL.md` Codex item names "as skill-auto-pipeline says" | VALID | Step 11 + Affected files |
| G12 | Claude | "steps below" / "(above)" in the follow-up rule | VALID | Step 11 |
| G13 | Claude | Fallback text quote wrong | VALID | Step 9 quotes both texts |
| G14 | Claude | Where you are must key on the Timeline; rows for commit and NEEDS DECISION resumes | VALID | Step 8 table rewritten |
| G15 | Claude | Failure budget in two files; saving counts core only; `main()` returns before `--start`; resumed run reads its worktree copy | VALID | Each fixed (step 8, decision text, step 12, Breaking changes) |
| G16 | Claude | `synced/` folder in `~/.claude/skills` | VALID | Only folders with a `SKILL.md` |
| G17 | Claude | Launch preflight checks only `SKILL.md` on the base | Not applied | The base has all files together after the merge; no plan change needed |

Only Codex found G1, G2, G4. Only Claude found G5–G17.

## Validation response

Applied G1–G16. G17 needs no change.

## Final edits check

Diff of `-pre-round-2.md` against the plan, read hunk by hunk. Problems found and fixed in this check:

- Decision "Project text for one step" still said the unattended upgrade moves the section (contradicted G5) → rewritten (Decisions taken for the owner).
- Breaking changes said `pipelineOf()` joins "in the order of the table" (contradicted G7) → old section order (Breaking changes; Tests).
- After merge expected the upgrade to move the conventions in every case → names both upgrade paths (After merge).

Unresolved: none.

Round 2 = max rounds, accepted fixes, final edits check done → READY (round 2 edits self-checked).
