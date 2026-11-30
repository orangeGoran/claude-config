# Validation round 4 — 20261130-190821-browser-test-flow-library-sonnet-logs

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-4.md`, NEEDS REWORK, 1 blocking issue)
- Regressions (round 3 edits, step a): none. Claude checked every round-3 change against the code (throttle before await, redaction patterns as `checkTail()`, script name, `close()` promise, `listFlows` error, `QA_DIR` rule, template item 4).

## Findings

| # | Source | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| K1 | Codex (blocking) | a dotted string is kept as an error code, so a dotted OAuth code is saved | VALID | round-3 rule "a string with a `.`" | error codes only `^[A-Z]+(_[A-Z0-9]+)*$` or `^[a-z_]+(\.[a-z_]+)+$`; tests `ab.CD12ef.gh` and (final check) `AB12CD34` |
| K2 | Codex | a body read still open at the timeout can leave the saved body incomplete | VALID | `settleLog()` returns the open count | `unreadBodies` in the summary and `, <n> bodies not read` in the count line; test |
| K3 | Claude | `logLine()` group order not defined | VALID | the test expects `2 × 404, 1 × 429, 1 × 500` | sorted by status; `0 HTTP ≥ 400` with none; test |
| K4 | Claude | a secret cut by the 300/500-character limit has no closing quote | VALID | `collectLog()` cuts bodies and console text; `upgrade-run.mjs` → `checkTail()` handles the same risk | a secret value ends at quote, `&`, `,`, `}`, space or end of text; test |
| K5 | Claude | camelCase secret names (`accessToken`, `clientSecret`) not matched | VALID | — | names that end in token, secret, password, passwd; tests |
| K6 | Claude | the brief gives the subagent the "Should I fix" row but no item 4 | VALID | template answer table row | the subagent fixes nothing and reports each finding with its item-4 class |
| K7 | Codex | integration of `close()` stays unverified | RAISED BEFORE (round 3, N1; round 2, N1) | no new evidence | none (Harness constraints keep it as a first-run check) |
| K8 | Codex | external benchmark evidence | RAISED BEFORE (round 3, N1) | no new evidence | none |

Only Codex found: K1, K2. Only Claude found: K3–K6.

## Validation response

Accepted and applied: K1–K6. Raised before: K7, K8. Rejected: none. No owner decision needed.

## Final edits check

`diff -u …-pre-round-4.md <plan>`, then the three checks (citations, cross-references, propagation):

- Problem: the first `summarizeLog()` bullet of step 1 still showed `{ warn = true }` while the new bullet and step 3 pass `unreadBodies`. Fix: Steps → step 1, signature `summarizeLog(log, { warn = true, unreadBodies } = {})`.
- Problem: the K1 rule ("upper-case letters, digits and `_` that starts with a letter") would keep an all-upper-case OAuth code such as `AB12CD34`. Fix: Steps → step 1, exact patterns `^[A-Z]+(_[A-Z0-9]+)*$` and `^[a-z_]+(\.[a-z_]+)+$`; Tests → Redaction, `"code":"AB12CD34"` is replaced.
- Rechecked the hunks of both fixes: step 1, step 3 and the Count line test use the same `unreadBodies` name; the kept values in the Redaction test (`ORDER_NOT_FOUND`, `errors.order.missing`, `123`) match the new patterns, and the replaced ones (`123456`, `4/0AeaYSHBxyz`, `ab.CD12ef.gh`, `AB12CD34`) do not.
- Unresolved problems: none.
