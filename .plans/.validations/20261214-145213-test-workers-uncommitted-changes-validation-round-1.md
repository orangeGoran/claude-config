# Validation round 1: 20261214-145213-test-workers-uncommitted-changes

- Claude: ON (APPROVE WITH CHANGES, 0 blocking, 12 should-fix)
- Codex: ON (NEEDS REWORK, 3 blocking, 2 should-fix)
- Regressions: none (first round of the run)

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (B1) | Empty patch runs `git apply`, which fails | VALID | Worker skips `git apply` for 0 bytes; route accepts `data: ""`; tests in worker, routes, wrapper |
| F2 | Codex (B2) | "Ignored files never in the patch" is false for tracked files that match an ignore rule | PARTIALLY VALID | Claim reworded to untracked ignored files; a changed tracked file goes in (it is part of the branch); decision bullet; wrapper test |
| F3 | Codex (B3) | Upload size checked only after `body()` read everything; 11 200 000 base64 chars > 8 MiB | PARTIALLY VALID | Exact limits 11 184 812 chars and 8 388 608 decoded bytes. Read-time limit rejected: main port is loopback only, and a limit in `body()` changes every POST route (chat images); recorded in Context and Decisions |
| F4 | Codex (SF1) | Pull main before restart | VALID | Step 14 |
| F5 | Codex (SF2) | Re-check plan-1 code after merge | INVALID (already step 1) | none |
| F6 | Claude 2 | Breaking changes omits the plan-1 test cases whose result changes | VALID | Breaking changes and step 10 |
| F7 | Claude 3 | `confirmPart()` has no 409 mapping | VALID | Step 3, Contracts, Affected files, wrapper test |
| F8 | Claude 4 | Slow build can loop rebuilds | VALID | Copy real index, one 20 s deadline, gap after `gone` |
| F9 | Claude 5 | Build must not block the poll loop | VALID | Background promise `p.patchJob`; 2-part test |
| F10 | Claude 6 | Add `patching` to one-offer-at-a-time rule | VALID | Step 5; test |
| F11 | Claude 7 | Upload-error message says "runs here" but offers again | VALID | No message on `error`; Contracts updated |
| F12 | Claude 8 | `buildPatch` signature mismatch | VALID | Contracts |
| F13 | Claude 9 | `gone` (409) does not cancel; cores held | VALID | `gone` → `cancelJob()` |
| F14 | Claude 10 | New worker with old coordinator (`caps`) | PARTIALLY VALID | Context names it; step 14 restarts the dashboard before the worker update |
| F15 | Claude 11 | Missing tests (400 on `/worker/patch`, 410 and 503 on upload) | VALID | Tests |
| F16 | Claude 12 | Parent item 2 says "not written yet" and only `one` | VALID | Parent plan updated after the loop (lead step) |
| E | Claude edge cases | ticket turns `run` while patching; restart between reserve and upload; stale remote ref | VALID | Context |

Only Codex found F2, F3, F4. Only Claude found F6–F15.

## Validation response

Applied F1, F2 (wording + decision), F3 (limits; read-time bound rejected with reason), F4, F6–F15 and the edge cases. Rejected F5 (step 1 already does it). F16 goes to the parent plan.
