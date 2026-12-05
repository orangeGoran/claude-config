# Validation round 3 — 20261204-001650-handoff-pilot

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES — `.plans/.validations/20261204-001650-handoff-pilot-validation-claude-3.md`
- Codex (`validate-plan`): ON — NEEDS REWORK — `.plans/.validations/20261204-001650-handoff-pilot-validation-codex-3.md`

## Regressions from round 2 edits

- R1: round 2 (F3) passed a mode per session, but `mark_ended_if_unfinished` reads the report Mode (`auto-pipeline.sh:186-190`) and `report_mode` reads only `[a-z]*` (`:134`); and arms in `verify` mode would change the `pr` owner-question rule (`skill-auto-pipeline/SKILL.md:145`). Raised by both. Fixed: no new mode; every pilot stop is a `BLOCKED: pilot …` status (final in every mode, `is_final_status`), set by the new `--pilot-stop`, and the Mode stays `pr`.
- R2: round 2 (F6 of round 1) denied Edit/Write on the original report folder, which contains the attempt folders. Fixed: exact-path denies.
- R3: round 2 (F4) put the end line at the end of Step 3.5, which is rendered only with the changelog module. Fixed: a checkpoint step outside every `@@IF@@` block; render test with the module off.

## Findings

| ID | Source | Finding | Verdict | Fix |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B2 | Session mode never reaches the final-status check | VALID (R1) | `BLOCKED: pilot …` stops, Mode `pr` |
| F2 | Codex B1 | Verify mode changes the pr owner-question rule | VALID (R1) | `--pilot-stop` keeps pr phase rules; test |
| F3 | Claude B2 | Folder deny blocks the arms' own files | VALID (R2) | Step 6 exact paths |
| F4 | Claude B3 | End line missing without the changelog module | VALID (R3) | Step 5 checkpoint; render test |
| F5 | Codex B3 | Extra lookups double-counted in the pass rule | VALID | Step 14/20: shown, not added |
| F6 | Codex B4 | GitHub guard cannot detect all writes | VALID | Step 6: read-only token via `GH_TOKEN`, empty `GH_CONFIG_DIR`; Open items owner action |
| F7 | Claude S | How the driver waits and reads ids | VALID | Step 12 detached driver |
| F8 | Claude S | `write_run_settings` rules for the new mode | VALID (moot) | No new mode |
| F9 | Claude S | Push URL covers only `origin`; config change not listed | VALID | Step 6 every remote; `created`; step 17 |
| F10 | Claude S | `vscode-session-copy.mjs` copies | VALID | Step 14 reads listed ids only; test |
| F11 | Claude S | Dry run needs an offline arm 0 option | VALID | Step 11 `run-arm 0 --offline` |
| F12 | Claude S | Resume keeps Mode `pr` | VALID | Step 1 |
| F13 | Claude S | `extra.tar` can hold `.env` copies | VALID | Contracts mode 600, no printing; step 17 |
| F14 | Codex S1 | Dry-run failures must stop the pilot | VALID | Step 19 |
| F15 | Codex edge | Browser-test page shared by attempts (`skill-3-test/SKILL.md:129`) | VALID | Step 4; affected file; test |
| F16 | Codex edge | Concurrent ticket comment vs. arm write | VALID (moot) | Comment count removed; read-only token |

Found by one validator only: F3, F4, F7-F13 (Claude); F2, F5, F6, F14-F16 (Codex).

## Final edits check

Self-check: step numbers inside the plan (steps 1-20; references "step 2", "step 5", "step 9", "step 13", "step 19") match the new order; the Example, Contracts, Steps, Tests and How to verify all use `--pilot-stop`, the `BLOCKED: pilot …` statuses, Mode `pr` and the end line `ship: checks done`; `SHIP CHECKED` and `ship-offline` no longer appear. No problem left.

## Validation response

Accepted: F1-F16. Rejected: none. Owner action (not a decision): the read-only GitHub token. Next: round 4 (last).
