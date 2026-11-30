# Validation round 2 — 20261130-130002-new-session-sheet

- Claude (plan-validator): ON — APPROVE WITH CHANGES (no blocking issues; round-1 fixes confirmed consistent)
- Codex: ON — NEEDS REWORK (2 blocking)
- Regressions from round 1 edits: none (the validator re-checked D9, D13, D14, Contracts, steps 3, 4, 9, 13, 14 and the Tests against the code)
- This is the last round (`--max-rounds 2`).

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex | Rethrow reaches the handler's `json(res, 500, { error: String(e) })`, which can show paths | VALID | Step 3 catches: removes the file (own try), logs with `redact()`, answers with `e.code` only; source check (harness cannot throw) |
| X2 | Codex | ⌘Enter in the sheet: the global listener returns while `keysOwned()`; no composition or double-submit rule | VALID | `submitKeyOf()` (with `isComposing`), textarea listener, `sheetBusy` flag; tests |
| X3 | Codex | `appStatus()` is from the prerequisite | RAISED BEFORE (round 1, X5) — wording strengthened: read the merged function first | — |
| X4 | Codex | Archive busy check is per dashboard | PARTIALLY VALID — the same limit as `chatRestart()` and the conductor | Harness constraints + docs known limit |
| C1 | Claude | `/skill-1-plan` count fails: all root chats share `ses-probe.jsonl` | VALID | Test checks exact lines and "no double" |
| C2 | Claude | The transcript file check cannot fail (scout test made it) | VALID | Test checks the new answer line |
| C3 | Claude | `waitForItem()` test not specified; real 250 ms wait | VALID | Pure function in the sheet block with `wait` stub |
| C4 | Claude | Archived test files need `chat: 'ask'` | VALID | Fixed |
| C5 | Claude | Closed sheet keeps typed text; 230104 `appStatus().typing` holds the reload | VALID | Empty the dialog after a good start |
| C6 | Claude | No project pill in 📦 Archived | VALID | `pchatItemHtml(c, withProject)` |
| C7 | Claude | Small: `hasChat` edit redundant; `dash.mjs` named wrongly as a state reader; D14 must not cut `/skill-1-planner`; tests must stop chats before removing files; double click | VALID (all but hasChat, kept as explicit and harmless) | Breaking changes names `restart.mjs` and `scripts/docs-media.mjs` (verified with grep); D14 regex `^\/skill-1-plan(?:\s+|$)`; isolation bullet closes chats with stop + New chat; `sheetBusy` |

Findings only one validator raised: X1, X2, X4 (Codex); C1–C7 (Claude).

## Validation response

All valid findings were applied. None needed an owner decision.

## Final edits check

`diff -u .plans/.validations/20261130-130002-new-session-sheet-pre-round-2.md .plans/20261130-130002-new-session-sheet.md` read hunk by hunk.

- Problem found: the function lists in Hard rules, Affected files (app.js and the test file), step 12 ("three pure functions") and the source check of step 13 did not name `submitKeyOf()`, `waitForItem()` and `sheetStart()` after the X2/C3 fixes. Fixed in Hard rules, Affected files, Steps 12 and Unit tests.
- Problem found: the isolation bullet said the stop ends the chat; `chatStop()` only interrupts. Fixed: stop, wait for `busy: false`, then `POST /api/chat/new` (`chatRestart()` ends the child).
- Cross-references: steps 1–20 keep their numbers; "step 10", "step 20" references still point at the right steps.
- Unresolved problems: none.
