# Validation round 1: 20261209-132816-run-usage-subagent-attribution

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-1.md`
- Regressions from the previous round: none (first round of this run)

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | A Read of a step skill switches the row at any time: finish reads `skill-3-test/SKILL.md` for its browser test; a second Read of `skill-4-verify` jumps back to `verify › setup` | VALID | `.claude/skills/skill-6-finish/SKILL.md` (the browser-test item names `skill-3-test/SKILL.md`); `markerOf()` / `phaseRows()` switch on every marker | Decisions, Reference deviation, Step 3: `ENTRY_READS` counts only from `preflight`; `skill-6-finish` not in `SHIP_READS`; new test "A Read of a step skill is an entry marker only" |
| F2 | Claude + Codex (blocking) | `cp` (outside `.plans/`) and `cmp` have no allow rule for a headless run | VALID | `.claude/settings.json` allows `Bash(diff *)` and `Bash(cp .plans/*)` only; `write_run_settings()` adds neither | Step 7: Write tool; How to verify: `diff`; Decisions bullet |
| F3 | Codex (blocking) | The real-log check needs access to the main checkout log and the transcripts | PARTIALLY VALID | `Bash(node .claude/scripts/run-usage.mjs *)` is allowed; the files may be missing in another setup | Step 8: evidence only, not a gate; a Timeline note when the files are missing; the real table when rows differ; main checkout from `git worktree list` |
| F4 | Codex | Warning text covers only "no parent", not loops and depth | VALID | plan Step 4 | Step 4 and tests: "no resolved parent call (no parent, a loop or more than 5 levels)" |
| F5 | Codex | Session scoping of agent ids | VALID | agent ids are per session folder | Decisions, Step 1 (key session id + agent id), Step 4, new test |
| F6 | Codex | Missing intermediate transcript / more than 5 levels | VALID | plan Step 4 | Decisions bullet; new test "A chain longer than 5 levels stops" |
| F7 | Claude | "Meta toolUseId wins" passes on today's code | VALID | `phaseRows()` already joins Agent calls by meta | Tests: marked as a guard test; the claim "each test fails" changed |
| F8 | Claude | Build the tool-id → transcript map once | VALID | plan Step 4 | Step 4: `ownerOf` built before the loop |
| F9 | Claude | Step 1 places the read after the compaction `continue` | VALID | `parseLog()`: `if (comp) { … continue; }` before the parent check | Step 1: read the link right after the object check |
| F10 | Claude | Changelog note should say the ledger keeps the old split | VALID | `insights.mjs` `runRecord()` reuse, `LINE_V` | Step 9 |
| F11 | Claude | Heartbeat lines with a parent id but no `agent_id` | VALID | real log has them | Decisions; Step 1; new test |
| F12 | Codex + Claude | Real-log numbers (23.07, no unattributed) not independently verified | PARTIALLY VALID | measured in the planning session; the run reproduces them in Step 8 as evidence | Step 8 (evidence, not a gate) |

Only Codex: F3, F4, F5, F6. Only Claude: F7, F8, F9, F10, F11.

## Validation response

Accepted: F1, F2, F4–F11 (applied). Partially accepted: F3, F12 (Step 8 is evidence, not a gate). Rejected: none. Owner questions: none.
