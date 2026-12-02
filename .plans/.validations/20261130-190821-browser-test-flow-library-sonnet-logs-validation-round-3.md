# Validation round 3 — 20261130-190821-browser-test-flow-library-sonnet-logs

- Claude: ON (`-validation-claude-3.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-3.md`, NEEDS REWORK)
- Regressions (round 2 edits, step a): none. Claude confirmed every round-2 fix against the code; the renumbered steps (1–13) match the round-2 log.

## Findings

| # | Source | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| T1 | both | the throttle (429) signal and the per-step request count have no test; with the body read moved, the throttle must be set before any `await` | VALID | `lib.mjs` `collectLog()` response handler sets `log.throttled` after `await res.text()`; `launch()` stops on `log.throttled` | step 1: throttle, noise and http sort at once; tests "Throttle at once" and "Request count per step" |
| R1 | Codex | an alphanumeric OAuth `code` in a JSON body is not redacted | VALID | the round-2 rule redacted only 4–8 digit codes | `code` is redacted unless it is an error code (upper case with `_`, or dotted); tests |
| R2 | Claude | the `sk-` pattern has no word boundary or minimum length | VALID | it would hide parts of `/v1/task-list` | `\bsk-[A-Za-z0-9_-]{16,}` etc., as `upgrade-run.mjs` → `checkTail()`; test keeps `/v1/task-list` |
| V1 | Codex | How to verify lacks the changelog validator | VALID | `changelog.d/AGENTS.md`: `changelog-validate.mjs --base origin/main` must print PASS | added |
| S1 | Claude | `basename(argv[1])` keeps `.mjs`; the name is not made safe | VALID | screenshot names are made safe in `lib.mjs` → `screenshot()` | step 3 `basename(…, ".mjs")`; step 1 makes the name safe; test with "Seed Order" |
| S2 | Claude | "a new `QA_DIR` per run" contradicts section 8 rechecks and round 2 reusing the folder | VALID | `SKILL.md` section 8 reuses `QA_DIR` | step 8: read the file that `close()` printed |
| S3 | Claude | template item 4 still says "retest that screen" | VALID | template Step 2.5 item 4 | step 11: the next round's subagent retests |
| S4 | Claude | the count-line fixture does not give the codes it expects | VALID | — | explicit fixture |
| S5 | Claude | the "about 50 ms" check can fail on a busy machine; the timer must be cleared | VALID | — | bounds 40–2000 ms; `settleLog` clears its timer |
| S6 | both | a second `close()` while the first runs returns too early | VALID | — | the second call returns the first call's promise |
| S7 | Claude | example path form differs from the template | VALID | template uses `/Users/ana/…` | step 11 uses `/Users/ana/…` |
| S8 | Claude | "the saved log is redacted" is wider than true | VALID | `smoke.mjs` and `patterns.md` save the raw summary | Hard rules line says only `log-*.json` is redacted |
| E1 | Codex | an unreadable `flows/` folder | VALID | — | `listFlows()` returns `error` and no scripts; test with mode `000` |
| N1 | Codex | external evidence and first-run proof | PARTIALLY VALID | the benchmark is outside the repo | already marked external in Goal and Harness constraints; no further change |

Only Codex found: R1, V1, E1, N1. Only Claude found: R2, S1–S5, S7, S8. Both: T1, S6.

## Validation response

Accepted and applied: T1, R1, R2, V1, S1–S8, E1. Partly: N1 (no change). Rejected: none. No owner decision needed.
