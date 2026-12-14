# Validation round 1: 20261214-122554-compaction-restore-and-skill-list

- Claude: ON (APPROVE WITH CHANGES, `-validation-claude-1.md`)
- Codex: ON (NEEDS REWORK, `-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| # | Raised by | Finding | Verdict | Change |
| --- | --- | --- | --- | --- |
| F1 | Codex B1, Claude B1 | No Implement-phase check: a later phase with a skipped or by-hand step gets the plan part and "do not read the whole plan" | VALID | Step 2: `readReport()` returns `implementing` (no `## Implementation` line and no `handoff: written; ` line; phase-implement-test.md item 1 writes the section, the launcher and skill write the cut line, also after a Codex step); step 5 returns null when not implementing; later-phase tests |
| F2 | Claude B1 | A by-hand step gets no Step line, so it looks open | VALID | Steps 3–4: `byHand` flag, never open; test |
| F3 | Codex B2, Claude N | `facts.steps` holds texts and stops at 60 | VALID | Step 2: `handled` numbers with no cap; step 4 uses it; tests with 70 lines and a 1-65 range |
| F4 | Codex B3, Claude B2 | The plan parts do not fit in 10,000 characters; JSON escapes not counted; `postJson()` cuts the end silently; the limit test always passes | VALID | Step 7: room computed in JSON characters, index first, step cut to room with a line-range note, small-room fallback; worst-case test asserts the index, the handoff line and the cut note |
| F5 | Codex B4, Claude N | The "stays on" test fixture and scope are wrong (no-worktree case turns off `skill-3-test`), and a typed list passes forever | VALID | Step 12: rendered repo as `$3`, the kept list built from the template folders and the Skill-tool calls; the no-worktree case stays |
| F6 | Codex N2, Claude N | `planParts()` shape and the source of step numbers do not match | VALID | Step 3 returns `steps`; step 4 takes `handled` and `steps` |
| F7 | Claude N | `postText()` has no `root`; `facts.plan` can be null | VALID | Step 7 adds `root`; step 5 returns null on null plan and on any error |
| F8 | Claude N | `planParts()` counts lines in code blocks; titles not trimmed | VALID | Step 3; test |
| F9 | Claude N | No test of the skill part of `PLAN_RULE` | VALID | Tests |
| F10 | Claude N | `contracts-jump` reason wrong (a jump plan runs as a pipeline run) | VALID | Step 11 drops it from the off list (19 names) |
| F11 | Claude N | Public-repo claim wrong: the plan names the client project | PARTIALLY VALID | Hard rules line reworded; the plan file keeps the run name, as the parent plan does |
| F12 | Codex E1 | Missing Hard rules section | VALID | Step 5 line; test |
| F13 | Codex E2 | Cut step or index needs a recovery note | VALID | Step 5 notes; tests |
| F14 | Codex E3, Claude N | A skipped step that the owner answered later | PARTIALLY VALID | `PLAN_RULE` keeps the sentence of `CONTINUE_RULE` about skipped steps (step 6); the hook shows the next unhandled step, the rule tells the session to do the answered step first |
| F15 | Codex N1 | Savings and the overrides are not proven by tests | VALID | Harness constraints: the after-measurement also compares the skill list |
| F16 | Claude N | Plan moved to `.plans/done/` needs a test | VALID | Tests |
| F17 | Claude N | The 14 bundled names come from one transcript | VALID (no change) | Already in Harness constraints: an unknown name does no harm; the after-measurement lists any name that stays |

Only Codex found: F12, F13, F15. Only Claude found: F2, F7, F8, F9, F10, F11, F16, F17.

## Validation response

- Accepted: F1–F10, F12, F13, F15, F16; partly accepted: F11, F14; no change needed: F17.
- Rejected: none.
- Owner decisions: none.
- Steps renumbered: old 7–14 are now 8–15; the references "step 9" and "step 11" in Tests now read 10 and 12, and "step 6" in step 5 reads step 7.
