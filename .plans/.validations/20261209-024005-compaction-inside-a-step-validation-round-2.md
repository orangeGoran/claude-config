# Validation round 2: 20261209-024005-compaction-inside-a-step.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (1 blocking, 8 non-blocking) — `20261209-024005-compaction-inside-a-step-validation-claude-2.md`
- Codex: ON — NEEDS REWORK (2 blocking, 2 non-blocking) — `20261209-024005-compaction-inside-a-step-validation-codex-2.md`
- Regressions from round 1 edits: none found. Step a checks: no `:line` citations in the edited hunks; step numbers unchanged (1–14), every `step <n>` reference still points at the right step; the round-1 fixes reached Goal, Decisions, Contracts, Affected files, Breaking changes, Steps and Tests (Claude validator confirmed consistency).

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | Step 2 calls `addTimeline` without `now`: every hook write throws, swallowed | VALID | Superseded by X-B1 fix: the hooks append with `clock(new Date())`; no `addTimeline` call |
| X-B1 | Codex | Whole-report atomic rewrite can erase a concurrent writer's change | VALID | Hooks append one line (`appendFileSync`), the launcher's `>>` pattern; test: old report is a byte prefix of the new one |
| X-B2 | Codex | Step marker precedence across resumes and policy work | VALID | Newest line per step number wins; `decided in the plan` work writes `Step <n>: done`; post rule names skipped vs done; test |
| X-N1 | Codex | Keep real-run checks visible | VALID (already there) | Step 14 also checks the marker line |
| X-N2 | Codex | Truncation of Step lines | VALID | Max 60 with a "left out" note; test with 70 lines |
| C-N1 | Claude | Five tests call `write_run_settings` with no slug and no `compact_window` | VALID | Step 5: test `$4` first; `--arg hooks` before `--args` |
| C-N2 | Claude | Pin env vars in default tests | VALID | Tests section |
| C-N3 | Claude | skill-2-implement has no parse place for `--unattended` | VALID | Step 6: one line in `## Step 0: Select the plan` |
| C-N4 | Claude | PreCompact stdout as summary instructions not proven | VALID | Marker line `[pipeline-compact-v1]`; step 14 checks the real summary |
| C-N5 | Claude | `pipelineBash()` not exported | VALID | Step 11: own copy |
| C-N6 | Claude | Missing asserts: usage lines, AGENTS.md sentence | VALID | Tests section |
| C-N7 | Claude | Off-reason order; very large numbers | VALID | Order defined (FRESH_SESSIONS=0 wins); `over 9999999` reason by length check |
| C-N8 | Claude | contracts.md "one compaction line" wording | VALID | Step 9 rewords it |

Findings only one validator found: C-B1 and all C-N items (Claude); X-B1, X-B2, X-N2 (Codex).

## Validation response

Accepted: all findings above. Rejected: none. No owner question. Round 2 is the last round (`--max-rounds 2`).

## Final edits check

- Ran `diff -u` of `-pre-round-2.md` against the plan. Each hunk does what its finding asked.
- Problem found and fixed: step 2 and the Goal example still said "every `Step` line" and "continue at the first plan step with no Step line", which contradicted the new precedence rule (newest per step number). Fixed in **Steps** item 2 (both `pre` and `post` texts and the post rule) and in the **Goal** example item 5. Checked again: the plan now says "the newest per step number" in each place, and the rule continues at the first step whose newest line is not `done`.
- Problem found and fixed: the Reference implementation "Files read" list still names `addTimeline()` and `writeAtomic()`; that is correct (they were read), and step 1 says why they are not used. No change.
- Unresolved: none.
