# Validation round 2: 20261212-103554-monaco-canceled-crossorigin

- Claude: ON (APPROVE WITH CHANGES, no blocking) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Regressions from round 1 edits: none (citations, step numbers and propagation of X2, X3, C1 checked: the first-frame rule is in Decisions, step 3 and Tests; check-slot in step 7 and How to verify; the page-only CORS check in step 5, Harness constraints and Browser test).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex (blocking) | Third file path should be apps/dashboard/test/dashboard-insights.test.mjs | RAISED BEFORE (round 1, X1) | No new evidence (it cites the same old plan text). Step 1 now says where the paths come from (`gh pr view 207 --json files`) so a reader sees why the old plan text differs. |
| X2 | Codex (blocking) | Scratch fixture script has no allow rule | PARTIALLY VALID | New evidence: the first plan's run log names setup.mjs, flow.mjs and flow-cdp.mjs that a headless run did run. Step 1 cites that and adds a blocked branch for a permission denial. No permission change (owner-only files). |
| X3 | Codex (blocking) | Another Canceled shape in PR mode plus a local-mode confirmation leads to a fix that cannot meet the goal | VALID | Step 1: another shape in PR mode stops the run; the local fallback runs only after 0 errors in PR mode. |
| X4 | Codex (should fix) | Missing-PR branch says both stop and use another PR | VALID | One retry in the same run with a fallback PR, then stop. |
| X5 | Codex (should fix) | main.js gets monaco.js through FEATURE_PAGES.pr, not a direct import | VALID | Wiring and Breaking changes corrected (`main.js:42`). |
| X6 | Codex | External claims not verified by the validator | INVALID | Checked while planning; step 1 and step 5 measure them. RAISED BEFORE (round 1, C7). |
| C1 | Claude (should fix) | Test dashboard without DASH_NO_SUMMARY makes paid claude calls with the linked keychain | VALID | `DASH_NO_SUMMARY=1` added to both start commands (`server.mjs` NO_SUMMARY; `test/dashboard-helpers.mjs`). |
| C2 | Claude (should fix) | Mixed Canceled shapes: step 5 asks for a fix that cannot work | VALID | Covered by X3; step 5 now fixes only the confirmed shape and lists any other shape under Open items. |
| C3 | Claude (should fix) | Step 5 cannot tell worker requests from page requests by URL | VALID | Step 5 reads the DOM: every Monaco script element has crossOrigin anonymous; Harness constraints and Browser test follow. |
| C4 | Claude | Scratch script allow rule not seen | RAISED BEFORE (round 1, C3) | See X2. |

Found by only one validator: X3–X5 (Codex), C1, C3 (Claude). Both: the scratch script permission (X2, C4).

## Validation response

- Applied: X2 (part), X3, X4, X5, C1, C2, C3; a clarity note for X1.
- Rejected: X6 (checked while planning).
- Raised before: X1, X6, C4.

## Final edits check

- Diff of pre-round-2 → plan read hunk by hunk. Each hunk does what its finding asked.
- Cross-references: "skip steps 2 to 8" matches the 8 steps; "stop as in the bullet above" points at the another-shape bullet; "the DOM read of step 5" in Harness constraints and Browser test points at step 5.
- Propagation: `DASH_NO_SUMMARY=1` is in both start commands (step 1, Browser test; step 5 says "same command"). No `sec-fetch-mode` text is left.
- Fixes made in this check: none needed. Unresolved: none.
- Lane check: `full (off: pipeline.fastLane is not set)`, unchanged.

Status: READY (round 2 edits self-checked).
