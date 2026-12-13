# Validation round 4 — 20261213-002653-bootstrap-suggest-values

This run: `--max-rounds 2`, round k = 2 (last).

- Claude: ON (`-validation-claude-4.md`, NEEDS REWORK; all round-3 fixes H1–H16 landed)
- Codex: ON (`-validation-codex-4.md`, NEEDS REWORK)
- Regressions (step a, diff `pre-round-3` → `pre-round-4`): none as such; the new post-apply step of 13b (H2) brought two new gaps, handled as J1 and J2.
- Raised before: 0

## Findings

| # | Finding | Raised by | Verdict | Action |
| --- | --- | --- | --- | --- |
| J1 | Files applied after the proof with no owner yes; settings.json write | Claude | VALID (`SKILL.md` Step 2 rules; test commands are allow rules in settings.json) | 13b: show the diff of only the Step 2.3 paths and ask once; settings.json via the `!` command |
| J2 | Undo of the test command leaves the shard value / breaks the parts step | Claude | VALID (`render.mjs` checkParams shards rule) | 13b undo leaves out the shard step; 13c step 2 condition |
| J3 | Markdown exclusion by a `.md` text search in test files is not proven | Codex (Claude should-fix) | PARTIALLY VALID | the scan now covers all tracked code files outside `.claude/`/`.codex/`, also the word `markdown`, large or unreadable files count as naming it; a static scan cannot rule out every dynamic read, so the report row asks the owner to undo it then (owner decision 4B); tests |
| J4 | Shell-character check must strip marks first | Codex | VALID (`render.mjs` command rule strips `<word>` marks) | step 3; test |
| J5 | `unitPaths` not put back when the full proof fails | Codex | PARTIALLY VALID | a suite run does not test which paths it covers; the proof of `unitPaths` is the scan of step 5 (stated in step 5 and 13c) |
| J6 | `--json` cost of the scan | Codex | VALID (non-blocking) | 1 MB cap per file (step 2, step 5) |
| J7 | `waitFree` not imported; no `read` option; "poll" | Claude | VALID | step 7, step 8, Wiring row; test counts reads |
| J8 | Wall time has no source in check-slot output | Claude | VALID | `at` field of `--line-free`; 13c measures both runs the same way; contracts |
| J9 | checklist rows "The paths the unit suite covers" and the summary order | Claude | VALID | step 12 |
| J10 | `--take pipeline.shards.e2e` test ran with empty testE2e | Claude | VALID (`bootstrap.example.json` testE2e "") | test sets testE2e |
| J11 | Fresh-setup test needs `git add -A` | Claude | VALID | test |
| J12 | `--config` file read needs the repo path | Claude | VALID | `facts.repo` (step 2, 3) |
| J13 | Nits: parent 3C wording; checkParams callers; node() env; proof when only unitPaths; --wait alone; wrapper and shards gap; failing-before suite; old runner flag | Claude | VALID | parent 3C line; Breaking changes; test spawnSync; 13c condition; step 10; step 3 note; 13c |

## Validation response

All blocking findings are fixed in the plan (J3 and J5 partially, with the reason above: owner decision 4B is the safeguard for a value that a static scan cannot fully prove). No owner question.

## Final edits check

Read the full diff `pre-round-4` → plan.
- Citations: no `:line` added. `liveOldSlots`, `TEST_EXT_RE` and the `render.mjs` command rule were opened again; `checkParams` callers verified with `grep -rln checkParams skills/bootstrap-project/scripts` (render, register, verify).
- Cross-references: steps still 1–16; "Step 2.3" and "Step 2.4" name the apply and the settings.json items of `SKILL.md` Step 2; the `waitFree` test math checked (busy, busy, free with pollS 30 → 3 reads, waitedS 60; waitS 30 → 2 reads).
- Propagation: the Markdown rule reached step 2, step 5, step 12, 13c and the tests, but not the Goal example → fixed in this check (example step 2 now names the code-file scan). The `at` field reached step 7, step 11, 13c and the CLI test.
- Unresolved: none.
