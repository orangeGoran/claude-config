# Validation round 2 — 20261130-190821-browser-test-flow-library-sonnet-logs

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions (round 1 edits, step a): none. Step numbers in the plan and the round-1 log pointed at the right steps; every round-1 fix reached Goal, Hard rules, Affected files, Steps, Tests and How to verify.

## Findings

| # | Source | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| B1 | both | duplicate keys (`duplicates[].key`, built from the URL with its query) are saved unredacted | VALID | `lib.mjs` → `collectLog()` request handler, `summarizeLog()` | `redactDeep()` of the whole summary; test with a token in a duplicate key |
| X1 | Codex | the Sonnet subagent may not get the run's Bash permissions | PARTIALLY VALID | `skill-4-verify/SKILL.md` rule audit: "subagents do not get the run's Bash permissions"; but 53 November pipeline browser tests ran `run.mjs` in general-purpose subagents (inventory 2026-11-30); two helper subagents had `node` refused | D6 fallback: a refused command → the session runs that round itself; Harness constraints names the first pipeline run as the proof |
| X3 | Codex | the HTML report page (`compare.mjs`) does not get the new section | PARTIALLY VALID | `compare.mjs` renders `items.json` | D7: log defects go into `items.json` `findings` (already rendered); count lines stay in the chat report; `compare.mjs` does not change |
| X4 | Codex | `close()` can save before pending body reads end | VALID | `lib.mjs` response handler pushes after `await res.text()` | the entry is pushed at once, the body read is tracked in `log.pending`, `settleLog(log, 2000)` before the save; tests for a slow and a stalled read |
| S1 | Claude | redaction of any name with `code`/`key` hides error codes | VALID | 4xx/5xx bodies hold error codes as evidence | exact name list; `code` only as a query parameter or a 4–8 digit JSON value; tests keep `ORDER_NOT_FOUND`, `messageKey` |
| S2 | Claude | redaction must not change the caller's objects | VALID | the summary returns log arrays by reference | `redactDeep()` copies; test that the input stays equal |
| S3 | Claude | no test fails without the step tag | VALID | the summary test passes with or without it | the collector moves to `log-summary.mjs` as `makeCollector()`; fake-page tests for the tag and the tag of a slow body read |
| S4 | Claude | `statSync` is not imported in `profile.mjs` | VALID | `profile.mjs` `node:fs` import | step 4 adds it |
| S5 | both | a symlink outside the store cannot run in place; tests need symlink cases | VALID | `run.mjs` checks the real path | D1, step 8 and `profile.md` say to copy it; tests with a symlink to a file and a broken symlink |
| S6 | Claude | project name `shop` clashes in the test file; `listFlows` not imported | VALID | `test/browser-usability-profile.test.mjs` writes `shop`; import line | `shop-flows`; step 7 adds the import |
| S7 | Claude | auth 429 counted twice in the count line | VALID | `collectLog()` puts throttled answers in `http` too | `logLine()` shows "auth 429" inside the HTTP part; test |
| S8 | Claude | `saveRunLog()` details open (time zone, first k, loop limit) | VALID | — | local time, k from 1, at most 100 tries |
| S9 | Claude | the subagent brief lacks the URLs, the notes path, how to start the skill, foreground | VALID | template Step 2.5 items 1–3, pipeline helper rules | step 11 brief lists them |
| S10 | Claude | README `collectLog` / `summarizeLog` row not updated | VALID | `README.md` helper table | step 10 |
| E1 | both | `close()` twice; a 429 inside `launch()`; logs per script and round in one `QA_DIR` | VALID | `launch()` closes the browser itself on a 429 | `close()` runs once; "no log" rule; the script name is in the file name |
| N1 | Codex | add isolated integration tests | PARTIALLY VALID | — | the collector is now tested with a fake page; the browser wiring stays with the first pipeline run (Harness constraints) |

Only Codex found: X1, X3, X4, N1. Only Claude found: S1–S4, S6–S10. Both: B1, S5, E1.

## Validation response

Accepted and applied: B1, X1 (partly), X3 (partly), X4, S1–S10, E1, N1 (partly). Rejected: none. No owner decision needed.
