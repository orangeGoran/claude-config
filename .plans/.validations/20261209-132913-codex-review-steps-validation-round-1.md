# Validation round 1: 20261209-132913-codex-review-steps

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `20261209-132913-codex-review-steps-validation-claude-1.md`
- Codex (validate-plan): ON — NEEDS REWORK — `20261209-132913-codex-review-steps-validation-codex-1.md`
- Regressions from the previous round: none (round 1 of this run).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | The chain test cannot see `engine_args`: `chainSetup().run()` calls `start_session` with its own prompt (test/bootstrap-project.test.mjs `chainSetup`), and chain prompts end with `--start-at=… --handoff=…` | VALID | Tests: a text test of the launch and resume lines, plus a chain run with the option in the given prompt and chain |
| F2 | Claude B2 + Codex B3 | The `argument-hint` (gated on `CODEX_IN_VERIFY`) and the Step 2.5 Codex part (gated on `MOD_CODEX`) disagree; `MOD_CODEX` can be on with `codexInVerify: false` (render.mjs `CODEX_IN_VERIFY`) | VALID | New render value `VERIFY_ENGINE_HINT`; code-review option with `CODEX_IN_VERIFY`, test-review option with `MOD_CODEX` and `MOD_TEST_REVIEW`; tests per combination; render.mjs in Affected files |
| F3 | Claude B3 | Under the sandbox, a test can fail inside (localhost server, `check-slot.mjs` writes `~/.cache/claude-check-slots`), which test-review counts as KILLED or `POSSIBLE PRODUCTION BUG` (test-review Step 3 item 6, Step 4) | VALID | Codex skill: baseline run before each check, `INVALID (sandbox: baseline failed / network / check slot)`; any sandbox INVALID → Claude fallback; Decisions bullet |
| F4 | Claude B4 | The hook checks run in the verify session, but the owner decision says `auto-pipeline.sh` (codex-per-step-parent.md, Decisions; pipeline-diet-3 parent item 8) | VALID | The bullet left "Decisions taken for the owner"; new Question 2 for the owner (A: in the session, recommended; B: also a launcher net); the plan is written for A |
| F5 | Codex B1 | The hook check sees only new status paths and hashes of already-changed production paths; it misses an already-dirty file, `.codex/`, deletes and renames | PARTIALLY VALID | Step 12 items 2 and 5: a full tree mark (status + hash of every listed path and every production file of the diff) before and after; `.codex/` added. Rejected part: gitignored files that are not in the status (they never ship, and test-review edits only production files of the diff) |
| F6 | Codex B2 | A stale report or a stale `## Revert check in progress` section can pass as this run's result | VALID | Step 12 item 2: crash recovery first, then copy the old report aside and write it empty; item 4: an empty report is a fallback case |
| F7 | Codex B4 | The repo's own `.claude/` copies are not changed by the run | INVALID | A headless run cannot write `.claude/` (skill-auto-pipeline hard rule "Never edit files under `.claude/`"); the earlier plans of this parent leave the own copies to the bootstrap upgrade (`.plans/done/20261208-162824-fresh-session-every-step.md`). Added the reason and the effect (no effect until the upgrade) to Affected files |
| F8 | Codex B5 | Steps implement option A of an open owner question | VALID | Steps 12.3 and 13 take the variant of the owner's answer; both variants written out; with no answer they are open owner questions of the run |
| F9 | Codex S1 | No evidence that launcher and skills always upgrade together | VALID | Breaking changes: partial upgrade behavior (Claude in both directions) |
| F10 | Codex S2 | Deterministic coverage of the Codex call | INVALID | The Codex call and its checks are rules of a model session; a fake Codex tests only the fake. Harness constraints say this, and the Measurement keeps the real-run check |
| F11 | Claude S | The Codex skill needs a replacement for "Never write a substitute review yourself" | VALID | Step 13 |
| F12 | Claude S | Codex module on + test-review off: the Codex skill names missing files | VALID | The skill moves to the test-review module folder |
| F13 | Claude S | Bare `bash -n` in Step 8 has no allow rule | VALID | Removed; the tests run it |
| F14 | Claude S | A POST of one step resets the others | VALID | POST merges; test |
| F15 | Claude S | Tests leave `engines.json` and `.codex` in the shared test HOME | VALID | `finally` cleanup in Steps 4 and 5 |
| F16 | Claude S | The card hard-codes 90 % | VALID | `nearPct` from `GET /api/engines`; test |
| F17 | Claude S | Step 7 import ≠ Wiring table | VALID | Wiring row fixed |
| F18 | Claude S | `--no-codex` plus `--code-review-engine=codex` is not defined | VALID | Step 11: `--no-codex` wins, row 1 says so |
| F19 | Claude S | Context does not name plan 9 (ship by script), which edits the same template | VALID | Context bullet |
| F20 | Claude S | The Timeline line names an engine that may not run | VALID | `engines requested: …`; verify rows name the real engine |
| F21 | Claude edge | Resume after the setting changed; non-object file; two tabs | VALID | Decisions bullets (resume uses the setting then; last save wins); `cleanEngines()` covers a non-object |

Found by one validator only: F1, F3, F4, F11–F21 (Claude); F5, F6, F7, F8, F9, F10 (Codex). F2 by both.

## Validation response

Accepted and applied: F1, F2, F3, F4 (as an owner question), F5 (partly), F6, F8, F9, F11–F21. Rejected with evidence: F7, F10, and the gitignored-file part of F5. The plan now has two owner questions (Question 1 sandbox, Question 2 where the hook checks run).
