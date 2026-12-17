# Validation round 2: 20261217-145346-ab-round-1-same-plan.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES; it confirms that F1 to F23 of round 1 landed)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 edits: 0 (step a: one citation "steps 5 to 8" corrected to "steps 5 to 10" before the round-2 snapshot; the Claude validator checked the round 1 fixes and found them correct)
- Raised before: 0

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| R2-F1 | Claude B1 | Codex `duration` is `{ secs, nanos }`, not a number | VALID | the rollout cited in Context has `"duration":{"secs":0,"nanos":4125}` | Context, Decisions, step 6, step 24 fake, tests (incl. missing duration → unsplit) |
| R2-F2 | Claude B2 | `parseTap()` does not fit real node TAP output (`error: \|-`, `# pass` always printed, load error in `# ` comments, `subtestsFailed` suite lines) | VALID | Node TAP reporter behaviour | step 16 rewritten; step 25 makes fixtures from a real run; tests for shape, behaviour, suite line |
| R2-F3 | Codex B3 | a runner failure must not count as a load failure | VALID | check-slot.mjs exit 2 paths | `judged` false / `unjudged` when no TAP plan line or exit 2; Decisions, Contracts, tests |
| R2-F4 | Codex B2 | stop rule counts tickets with missing measurements | VALID | runStats() can return null totals | counted ticket needs finite totals, no unmeasured Codex session, unjudged 0, denominator > 0; tests |
| R2-F5 | Codex B4 | plan session lost when the chat went on after launch | VALID | mtime upper bound | no upper bound on change time; window by line timestamps; test |
| R2-F6 | Codex B1, Claude S7 | private path in Context | VALID | AGENTS.md public repo rule | path written as `<tmp>/claude-<uid>/<project folder>/…` |
| R2-F7 | Claude S1 | judge runs B's own copy of check-slot.mjs | VALID | check-slot.mjs root from cwd | the main checkout's copy with cwd = judge copy |
| R2-F8 | Claude S2 | signature gaps (writeSideA repo, runHidden outDir, rollouts cwd filter, tasksText shape) | VALID | steps 5, 8, 11, 16 | all four added |
| R2-F9 | Claude S3 | A key list lacks `v` and `plan` | VALID | Contracts | added |
| R2-F10 | Claude S4 | roundRows() reads the real tickets.json | VALID | step 21 | `tickets` input |
| R2-F11 | Claude S5 | subagent check-slot calls not counted | VALID | step 5 | counted (Decisions, steps 5 and 10, test) |
| R2-F12 | Claude S6 | docs/ab-test.md:40 "Plan 3 reads them…" and side-b.mjs header | VALID | docs/ab-test.md:40, side-b.mjs:1 | steps 26 and 3 |
| R2-F13 | Claude S8 | runHidden() real path untested | VALID | Tests | unit test with a fake `run` |
| R2-F14 | Claude S9 | diffStat test counts not exact | VALID | fakeRepo() adds src/a.test.mjs | exact count 2 |
| R2-F15 | Claude S10 | `started after` only for the first part | VALID | check-slot.mjs:1595-1600 | `multiPart` count; test |
| R2-F16 | Claude edges | no-line path test; reuse hidden result; neutral review folder; wallMin holds think time; unsplit share | VALID | see report | all five in Decisions, steps 16/18/22 and Tests |
| R2-F17 | Codex S2 | changelog validator command missing in How to verify | VALID | changelog.d/AGENTS.md; allow rule `Bash(node .claude/scripts/changelog-validate.mjs*)` | added |
| R2-F18 | Codex S3 | roadmap line keeps "3–5 merged tickets" | VALID | docs/roadmap.md:70 | step 28 rewrites the whole line |
| R2-F19 | Codex S1 | /tmp/abcost not verifiable | PARTIALLY VALID | round 1 F16 already put all the logic into steps 5-10 | no further change |

Only Claude: R2-F1, R2-F2, R2-F7 to R2-F16. Only Codex: R2-F3, R2-F4, R2-F5, R2-F17, R2-F18. Both: R2-F6.

## Validation response

All blocking items of both reports are fixed in the plan; all should-fix items are applied. No owner decision was needed.

## Final edits check

- Read every hunk of `diff -u -pre-round-2.md <plan>` (43 lines added, 30 removed).
- Fix made: the new Context line had "prints no line start line" → "prints no start line" (Context, check-slot bullet).
- Cross-references: steps keep their numbers (1 to 29); "steps 15 and 16" in step 18 and "step 25" in Context point at the right steps; "steps 5 to 10" in Reference is right.
- Propagation: `unjudged` is in Decisions, Contracts, step 16, step 22 and Tests; `multiPart` is in Decisions, Contracts, step 5, step 22 and Tests; the neutral review folder is in Decisions, step 18 and Tests (the old `review-b-<n>/` folder text is gone; `judge/review-b-<n>.json` stays as the result file in the sandbox, which Codex does not see).
- Unresolved problems: none.
- Lane check after the edits: `full (R1 size: 61 files, limit 4)` (unchanged).
