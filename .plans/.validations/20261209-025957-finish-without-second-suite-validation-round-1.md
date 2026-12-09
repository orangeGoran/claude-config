# Validation round 1: 20261209-025957-finish-without-second-suite

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions from the previous round: none (first round)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | Part 1 item 8 "Else run `Test (full)` once" can run unattended when no production code changed (`skill-6-finish/SKILL.md:70`) | VALID | Decision and step 7 split item 8: unattended always runs the Scoped gate; interactive only runs Test (full); test pins the texts |
| F2 | Codex B2 | Scoped gate also falls back when "Test (one file)" is "not available yet" (`skill-auto-pipeline/SKILL.md:152`) | VALID | Decision, Context and step 7 defer that fallback too |
| F3 | Codex B3 | How to verify lacks the full suite command | VALID | Added `node .claude/scripts/check-slot.mjs full` (AGENTS.md Commands "Test (full)") |
| F4 | Claude B2 | (e) finish entry also matches "in `--stop-after=pr`, to item 5.2" (`skill-auto-pipeline/SKILL.md:97-99`) | VALID | Step 5 makes the two entry points exclusive by `--start-at` |
| F5 | Codex N1 | Goal and release note say "never in its session" but exceptions stay | VALID | Goal and step 13 name the exceptions |
| F6 | Claude N1 | "a second suite cut" at `auto-pipeline.sh:759` and `:827` | VALID | Step 1 and Affected files |
| F7 | Claude N2 | third new unit assert passes without the change | VALID | Step 2 uses `started` without `suite:` |
| F8 | Claude N3 | second chain case ends `ENDED — session exited before finishing` | VALID | Step 3 asserts `/^## Status: ENDED/m` |
| F9 | Claude N4 | plan 3 also edits `fakeClaude()` and the end of the Fresh sessions list | VALID | Decision bullet on shared files corrected |
| F10 | Claude N5 | new finish lines belong in the "Finish Timeline lines" bullet (`contracts.md:59`) | VALID | Step 11 and Affected files |
| F11 | Claude N6 | Part 4 should map `--suite-result <path>` to the Final run; item 7.6 passes it only with `--start-at=finish` | VALID | Steps 5 and 9 |
| F12 | Claude N7 | test-review fallback to Test (full) stays | VALID | Named under Open decisions |
| F13 | Claude N8 | per-phase rule changes a verify→pr resume chain | VALID | Breaking changes bullet |
| F14 | Claude N9 | second em-dash guard (`test:2439`) not named | VALID | Step 10 names the test `one full unit-suite run per pipeline run: …` |

Found by one validator only: F2, F3, F5 (Codex); F4, F6–F14 (Claude). Found by both: F1.

## Validation response

All 14 findings VALID; fixes applied to the plan. No owner decision needed. Accepted blocking fixes: F1, F2, F3, F4 → round 2 runs.
