# Validation round 2: 20261210-102505-compaction-defects

- Claude (plan-validator): ON — APPROVE WITH CHANGES (no blocking) — `20261210-102505-compaction-defects-validation-claude-2.md`
- Codex: ON — NEEDS REWORK — `20261210-102505-compaction-defects-validation-codex-2.md`
- Regressions (step a, round 1 edits): one propagation miss found and fixed before the round 2 snapshot: step 7's doc-comment reason still said only the launcher and hooks append at the end of the file (fixed to match the corrected Context). Claude round 2 checked the round 1 edits (awk on macOS, `cuts_before=""`, the multiset need, the read-only folder test, the changed asserts, the allow rules): no regression.

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| G1 | Codex (blocking) | `sheet --out` can be the run report: the rename and the Timeline write would destroy one of them | VALID | Step 4: `checkSheetOut(cwd, out, reportFile)` refuses any run report (direct, `..`, symlinked parent) before any change; tests added |
| G2 | Codex (blocking) | `parseArgs()` refuses `\|`, `'`, backtick, `$`, so "any `--out`" is not true | PARTIALLY VALID | Decision narrowed; Step 5 fallback: such a path keeps today's direct Write; test for the reason and the rendered fallback text |
| G3 | Codex (should fix) | Mark the web run diagnosis as not verified | INVALID | Verified read-only in this session and by Claude round 1 (report lines 50, 105, 116, 223 and the log patch) |
| G4 | Claude | Guard allow tests pass without the fix (unknown command has empty stdout) | VALID | Allow cases also assert empty stderr |
| G5 | Claude | The `next_fresh_phase … alone` helper list and `cuts()` block still use `handoff_cuts` | VALID | Tests section names both changes |
| G6 | Claude | #113 also edits `skill-auto-pipeline` item 5 | VALID | Shared files list updated |
| G7 | Claude | New tests need names that the step 11 pattern selects | VALID | Named the chain test and the rendered-text test |
| G8 | Claude | `--out` bullet too broad (parser characters) | VALID (= G2) | Same fix |
| G9 | Claude | `check-slot.mjs full` must run in the background | VALID | Note under How to verify |
| G10 | Claude | `<out>.tmp` symlink edge case | VALID | Refused-call test |

Only Codex found G1, G2. Only Claude found G4–G7, G9, G10.

## Validation response

Applied G1, G2, G4–G10. Rejected G3 with evidence. No owner decision needed.

## Final edits check

Diff of the round 2 edits read against steps 4–5, Tests, Context and Decisions. Fixes made in this check (no validator read them):
- Step 4: the `main()` call `checkSheetOut(cwd, opts.out)` → `checkSheetOut(cwd, opts.out, file)`, and `file`/`text` are `null` without `--report`.
- Step 4: the Timeline write after the rename gets its own `try` (`writeAtomic()` throws a plain error).
- Reference implementation: the `checkSheetOut()` mirror line names the "not a run report" check.

Unresolved problems: none.
