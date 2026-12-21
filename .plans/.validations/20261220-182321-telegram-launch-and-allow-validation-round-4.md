# Validation round 4: 20261220-182321-telegram-launch-and-allow.md

Run of 2026-12-21 (`--max-rounds 2`, round k=2, the last).

- Claude: ON (APPROVE WITH CHANGES, 0 blocking, 11 should-fix) — `20261220-182321-telegram-launch-and-allow-validation-claude-4.md`
- Codex: ON (NEEDS REWORK, 5 blocking) — `20261220-182321-telegram-launch-and-allow-validation-codex-4.md`
- Regressions from the round 3 edits (step a): none. Claude checked every round 3 edit against the code; step numbers and references agree.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | `redactFull()` leaving text unchanged does not prove no secret (no Basic auth, `-u user:pass`) | VALID (new evidence: watch.mjs redactFull has no Basic pattern) | Fail-closed list of credential signs: such an input gets no input block and no buttons; tests with a Basic header and `-u ana:pw0000`. No owner question: the owner's 1B (full command before Allow) holds; a suspicious input only loses the phone buttons |
| F2 | Codex B2 | The push check proves only that a file exists on origin; an older origin copy can run | VALID | One `git show` of the origin copy on `planBase || pipelineBase`; refuse when it differs from the local text (as `conductorLaunch()` compares `goBlob()`); fail closed on a failed read; tests |
| F3 | Codex B3 | The launch line does not recheck sprint, merge and PO holds at the queued start | INVALID for this plan | Pre-existing behavior of the shared launch line (the dashboard's ▶ Launch has it too; the parent decision sends the tap through the same path). Named as a known limit in Context; ticket orangeGoran/claude-config#441 |
| F4 | Codex B4 | No validation-log or trusted-jump check | VALID | `launchBlock()` checks `hasRoundLog()` and `jumpPlanTrusted()` as `conductorLaunch()`; wiring; tests |
| F5 | Codex B5 | The async scan before the claim can overwrite rule or held-card changes | VALID | The scan runs before part 1; part 1 does its own fresh `load()` and claim with no await, as today; tests for a change during the scan and two overlapping asks |
| F6 | Codex NB1 | No real integration test | RAISED BEFORE (round 3, F8) | No change |
| F7 | Codex NB2, Claude SF8 | The scan has no bound | VALID | At most 5 candidate slugs, a 20 s scan limit; test |
| F8 | Claude SF1 | Start now is on origin/main (52a0290e) | VALID | Step 1 and 2 move it unconditionally (`git branch -r --contains 52a0290e` → origin/main) |
| F9 | Claude SF2 | `card.acts` and the computed acts can give two Status buttons | VALID | `card.acts` replaces the computed list |
| F10 | Claude SF3 | Short mode shows only the title line, so no Launch button | VALID | Stated in step 5, the docs step and a test |
| F11 | Claude SF4 | Push read and PO read used different bases | VALID | One read on `planBase || pipelineBase` (see F2) |
| F12 | Claude SF5 | `commitAt` units | VALID | Seconds × 1000, null when not a number |
| F13 | Claude SF6 | "The watcher started this plan already" guard missing | VALID | Added to `launchBlock()`; test |
| F14 | Claude SF7 | poll.test.mjs (733 lines, `wc -l`) would pass 800 lines | VALID | New `poll-launch.test.mjs` and shared `poll-helpers.mjs`; Affected files, How to verify |
| F15 | Claude SF9 | HELP_TEXT wrong while the queue is off | VALID | New wording |
| F16 | Claude SF10 | Lane count | VALID | Lane check rerun: `full (R1 size: 17 files, limit 4)` |
| F17 | Claude SF11 | Duplicate "failed watcher start" test item | VALID | Test list rewritten |
| F18 | Claude edge cases | Cut slug, fourth plan, plans folder not `.plans` | VALID | `…` after a match drops it; 3-button test; `<rel>` from `plansDir` |

Only Claude: F8–F18 (F7 both). Only Codex: F1–F6.

## Validation response

Accepted: F1, F2, F4, F5, F7–F18. Rejected: F3 (pre-existing, out of scope; ticket #441). Raised before: F6. No owner question.

## Final edits check

Diff of `-pre-round-4.md` against the plan, read hunk by hunk.

- Citations: `conductorLaunch()` guards (`hasRoundLog`, `jumpPlanTrusted`, `failedStartRetry`, `commitAt`, "the watcher started this plan already") re-read in `features/conductor/routes.mjs`; `onConductorAsk()` part 1 re-read in `features/telegram/routes.mjs`; `redactFull()` re-read in `core/watch.mjs`; commit 52a0290e is on origin/main.
- Cross-references: step numbers unchanged (1–12); "step 3", "step 4", "step 5", "step 8" still point at the right steps; no `cat-file` left.
- Propagation: the test file split reached Hard rules, Affected files, Wiring note, step 10, Tests, Harness constraints and How to verify; the origin-copy read reached the Decision line on start guards, step 5 and Tests; the credential list reached the Decision and Tests.
- Problem found and fixed: the cut-slug edge case (Claude) had no rule yet; step 5 now drops a match followed by `…`.
- Unresolved problems: none.
