# Validation round 2 — 20261204-001650-handoff-pilot

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES — `.plans/.validations/20261204-001650-handoff-pilot-validation-claude-2.md`
- Codex (`validate-plan`): ON — NEEDS REWORK — `.plans/.validations/20261204-001650-handoff-pilot-validation-codex-2.md`

## Regressions from round 1 edits

- R1: round 1 (F10) moved the ticket evidence after the PR body write in pilot runs. The PR body `## Screens` blocks need the evidence links (`skill-5-ship/SKILL.md` Step 5) and the 5.5 gate checks them, so arm 0 would stop `BLOCKED — browser test`. Raised by both validators. Fixed: the order is not changed; the window now ends at the new Timeline line `ship: checks done` (end of Step 3.5), before Step 4.
- R2: round 1 (F14) pinned the base merge, but the pr overlay allows only `git merge --no-edit origin/<base>` (`auto-pipeline.sh:292-293`). Fixed: step 6 adds the `<sha>` allow rule when the report has a pilot base.
- R3: round 1 (F5) reused `start_session`, whose `mark_ended_if_unfinished` rewrites `VERIFIED` to `ENDED` outside verify mode (`auto-pipeline.sh:147-155, 186-193`). Fixed: `--pilot-arm` passes the mode per session (`verify`, `ship-offline`, `pr`) and `SHIP CHECKED` is final for `ship-offline`.

## Findings

| ID | Source | Finding | Verdict | Fix in the plan |
| --- | --- | --- | --- | --- |
| F1 | Claude B1 | Pinned-base merge refused | VALID (R2) | Step 6 allow rule |
| F2 | Claude B2 | Deny rules block `gh issue view`/`gh pr view` that the decision sheet reads | VALID | Step 6 denies writes only |
| F3 | Claude B3 | Arm reports become `ENDED` | VALID (R3) | Step 6 per-session mode; `SHIP CHECKED` |
| F4 | Claude B4, Codex B2 | Ticket evidence after the body breaks arm 0 | VALID (R1) | Step 5: window ends at `ship: checks done` |
| F5 | Claude B5 | `ship-offline` not mapped onto the phases | VALID | Step 4 phase map |
| F6 | Claude B6 | No tests for `--pilot-arm`, `run-arm`, cleanup, merge rule, preflight | VALID | Tests: run-arm, cleanup, bootstrap tests for `--pilot-arm` |
| F7 | Codex B1 | Copied report fails the identical-hash check | VALID | Step 7 expected copy; guard keeps the original hash |
| F8 | Codex B3, Claude S | Modes: pilot must be `--to-pr`; launcher flag is not a `--stop-after` value | VALID | Step 1: `--to-pr` only, run settings stay `pr` |
| F9 | Codex B4 | Lookup tokens cannot be attributed per tool result | VALID | Step 14: count and size, tokens as a stated estimate |
| F10 | Codex B5 | Deny rules do not isolate shell writes or all network writes | PARTIALLY VALID | Step 6: per-worktree push URL blocks pushes; narrowed guarantee stated; step 8 detects GitHub writes |
| F11 | Codex B6 | No immutable snapshot for retries | VALID | Contracts `snapshot/`; steps 7, 12, 17 |
| F12 | Codex S2 | Cold-start adjustment hides observed totals | VALID | Step 14: observed and adjusted both shown; decision uses observed |
| F13 | Codex S3 | Changelog validation missing | VALID | How to verify |
| F14 | Codex S1 | Codex preflight and resume unverified | VALID | Step 13: pilot waits for the dry run |
| F15 | Claude S | Dashboard text wrong (`server.mjs:547` shows the real run as running) | VALID | Hard rules known limit corrected |
| F16 | Claude S | Step 4 cited the commit-mode body item | VALID | Step 5 cites `skill-5-ship` Step 5 |
| F17 | Claude S | Session id unknown at launch | VALID | Step 1 writes it after the session ends |
| F18 | Claude S | `usage()` `sed` range | VALID | Wiring |
| F19 | Claude S | Each arm needs its own log and settings files | VALID | Contracts attempt folder; step 6 |
| F20 | Claude S | `run-usage.mjs` reads the stream-json log; fork window | VALID | Reference implementation deviation; step 14 |
| F21 | Claude S | `cpSync` without `verbatimSymlinks` points pnpm links at the original | VALID | Contracts, step 7, test |
| F22 | Claude S | Arm cleanup needs the submodule deinit | VALID | Step 17 |
| F23 | Claude S | New text inside the right template blocks | VALID | Wiring; bootstrap test |
| F24 | Claude edges | Resume before the pause; A2 after arm 0; unpushed submodule commit; dev server; browser-test page; large ignored folders; foreground wait | VALID | Steps 1, 7, 8, 12; Open items (browser page) |
| F25 | Codex edges | Partial snapshot; equal-size skip-list change; dirty submodule marks; leftover end files; base or evidence change during a pause | VALID | Steps 7, 12, 14, 16 (skip-list limit stated) |

Found by one validator only: F1-F3, F5, F6, F15-F24 (Claude); F7, F9-F14, F25 (Codex).

## Final edits check

Self-check of the rewrite: the step numbers cited inside the plan (steps 1-20, "step 8", "step 9", "step 13", "step 19") were checked against the new numbering; the Example, Affected files, Tests and How to verify use the same end line (`ship: checks done`), statuses (`SHIP CHECKED`) and modes. No problem left.

## Validation response

Accepted: F1-F25 (F10 partly: full shell isolation is not possible with deny rules; the plan narrows the guarantee and detects writes). Rejected: none. Owner decisions: none new. Next: round 3.
