# Validation round 2: 20261209-132816-run-usage-subagent-attribution

- Claude: ON (APPROVE WITH CHANGES) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Regressions from round 1 (step a, diff of `-pre-round-1.md` → `-pre-round-2.md`): none open. One propagation gap found and fixed before the round: the Reference implementation mirror still said `STEP_READS`; changed to `ENTRY_READS`.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | `toolRow` and `ownerOf` keyed by tool id only; a tool id of another session could resolve a parent | VALID | `phaseRows()` `agentRow` keyed by id alone; the plan asked for session scope | Decisions bullet; Step 4 keys `toolRow` and `ownerOf` by session id + tool id; new test "A tool id of another session is no parent" |
| F2 | Codex (blocking) | Entry-marker test used short paths that the `ENTRY_READS` matcher does not accept | VALID | Step 3 matcher needs `.claude/skills/<name>/SKILL.md` | Test uses full `/tmp/wt/.claude/skills/…` paths for every Read |
| F3 | Claude (blocking) + Codex | Step 8 used `git worktree list`, which has no allow rule | VALID | no rule in `.claude/settings.json`, `RUN_EXTRA_ALLOW` or `write_run_settings()` | Step 8 takes the folder of the run's `--report` path |
| F4 | Claude | Heartbeat test passes today | VALID | today it lands in `unattributed` | Warning assert added; the "fails today" note names it |
| F5 | Claude | "Max 5 levels" is unclear; self-loop | VALID | plan Step 4 | "at most 5 hops", start transcript in `seen`; Decisions and warning text say hops; new self-loop test |
| F6 | Claude | `subLine()` needs `session_id`; the S2 test needs S2 lines in the log | VALID | `loadSubagents()` reads only session ids of the log; `rowsOf()` throws for a missing session | Step 6 helper; session test adds S2 lines |
| F7 | Claude | 128 + 209 + 3 = 340, not 337 | VALID | Context item 2 | 340 |
| F8 | Claude | Insights shows old and new split side by side | VALID | `LINE_V` unchanged | Hard rules restart line: note in Open items |
| F9 | Claude | Edge cases: same tool id in two transcripts; resume reads a step skill | VALID | — | Decisions bullets; new test "first wins" |
| F10 | Codex + Claude | Real-log numbers not verified by the validators | RAISED BEFORE (round 1, F12) | no new evidence | none |

Only Codex: F1, F2. Only Claude: F4–F9.

## Validation response

Accepted: F1–F9 (applied). Raised before: F10. Rejected: none. Owner questions: none.

## Final edits check

Diff `-pre-round-2.md` → plan, read hunk by hunk; citations (no `:line` in the plan), step cross-references (Step 1, 4, 6, 8) and propagation (Decisions, Affected files, Steps, Tests) checked.

- Fixed: the Decisions bullet on depth-2 subagents still said "max 5 levels" → "at most 5 hops" (Decisions taken for the owner).
- Fixed: the Step 4 warning text still said "more than 5 levels" → "more than 5 hops" (Steps).
- Unresolved: none.
