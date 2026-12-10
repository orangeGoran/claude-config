# Validation round 2 — 20261210-140356-lane-rules-and-check

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from step a (round 1 edits): none found. The round 1 hunks were read again; the untracked-folder gap (C3 of round 1) did not reach the line rule fully — fixed here as D1.
- Raised before: 0

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| D1 | Claude (blocking) | untracked folder (embedded repo) is read for lines → EISDIR, and R1 runs before R2 | VALID | folder not read, 0 lines, R2; test |
| D2 | Claude (blocking) | `.gitmodules` `ignore = dirty/all` or `diff.ignoreSubmodules` hides a submodule change | VALID | `--ignore-submodules=none` on every `git diff`; tests |
| D3 | Claude | Step 0 lane read placed before the plan is resolved | VALID | step 8 places it after "Say which plan you resolved" |
| D4 | Claude | lane check after step e vs step d part 1 | VALID | new step d part between part 3 and part 4; full → fast only rewrites the line |
| D5 | Claude | Claude OFF on a fast plan: which round runs Codex; skipped vs OFF | VALID | same round runs Codex; skipped is not OFF; BLOCKED when Codex also unavailable |
| D6 | Claude | report value for skipped Codex; Step 7 bullet inside one codex block | VALID | `Codex skipped (fast plan)`; bullet after both status blocks; tests |
| D7 | Claude | version item text includes the path; planners not told to write "the version raise" | VALID | item text without spans; template note "One path per item" + version-raise wording |
| D8 | Claude | only the first backtick span counts | VALID | every span without a space counts; test |
| D9 | Claude | weak fence and `gen/` tests | VALID | fenced bullet with a risky path; `x/gen/a.ts` case |
| D10 | Claude | `changelog-validate.mjs` not a Commands row | VALID (doc) | note under How to verify |
| E1 | Codex (blocking) | version file mode change not compared | VALID | same regular-file mode required; chmod test |
| E2 | Codex (blocking) | `/secret` gets the any-depth prefix | VALID | anchored flag; test |
| E3 | Codex (blocking) | API-client file names not in frontend defaults | VALID | new pattern (checked with node); tests |

Only Claude: D1–D10. Only Codex: E1–E3.

## Validation response

All 13 accepted and applied. No owner decision needed.

## Final edits check

Diff of `-pre-round-2.md` against the plan read hunk by hunk. Citations: no `:line` citations in the plan. Cross-references: steps not renumbered; "step 6", "step 9", "step 10", "step 12" still point at the right steps. Propagation fixes made in this check:

- Contracts → plan-mode reasons: added `R2 dependency: submodule <path>` (the submodule rule applies to plan mode too).
- Tests → removed the old weak fence sentence ("a file named only inside a fence…"); the new fenced-bullet case replaces it.

Unresolved: none.
