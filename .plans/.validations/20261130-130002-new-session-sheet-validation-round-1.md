# Validation round 1 — 20261130-130002-new-session-sheet

- Claude (plan-validator): ON — APPROVE WITH CHANGES
- Codex: ON — NEEDS REWORK
- Regressions from the previous round: none (first round)

## Findings

| ID | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C1 | Claude | The fake `claude` answers a text with `plan` with an `ExitPlanMode` request (`perm-3`), so the "New plan" test cannot see `answer: /skill-1-plan …` | VALID (`dashboard.test.mjs` `if (/plan/.test(q))`) | Test now answers `perm-3` and expects `… (approved)` |
| C2 | Claude | After Stop on a held turn the fake runs a 9.5 s turn, so the archive right after Stop is refused | VALID (fake interrupt branch) | Test waits for `busy: false`, `bg: 0` |
| C3 | Claude | No step adds project chats to the palette (`paletteDraw()` uses `[...plans, ...wts]`) | VALID | Step 9 + source check |
| C4 | Claude | The parent line says "(the group chat)"; D1 does not use it, and Context hid that | VALID | Context states it; parent line 19 rewritten now; step 20 marks built |
| C5 | Claude | `appStatus()` change has no test, and the 230104 test stubs no `pcs` | VALID | Test bullet added |
| C6 | Claude | Archived-cap test count and `gone-demo` registry not isolated | VALID | Cap removed (see X4); isolation bullet; registry restored in `finally` |
| C7 | Claude | `await refresh()` can return at once | VALID (`refresh()` returns when `ticking`) | `waitForItem()` + test (same as X3) |
| C8 | Claude | The sheet sent `chatMode`, which can be `auto`, in the main checkout | VALID | D13: server starts in `default`; body has no mode |
| C9 | Claude | `checkAlerts()` loops only over plans | VALID | Step 9 loops over `[...plans, ...pcs]` |
| C10 | Claude | Archived chats drawn by `itemHtml(p, true)` show the slug and a queue box | VALID | Step 9 draws them with `pchatItemHtml()` |
| C11 | Claude | `docs/roadmap.md` still says phase 3 not written | VALID | Step 20 updates it at run time (this session must not edit the roadmap) |
| C12 | Claude | Small: transcript wording, 403 test needs `Origin`, scout writes `ask/`, Shipyard title bar check, a typed `/skill-1-plan` twice | VALID | Each fixed (wording, raw fetch, Breaking changes, browser test, D14) |
| X1 | Codex | Archive guard checks only `busy`, not background tasks | VALID (`bgTrack`, `chatting` uses `bg.size`) | Step 4 checks `busy || bg.size`; new test |
| X2 | Codex | Launch closes the sheet without checking `r.ok` | VALID | Step 13: success actions only on `r.ok`; error line |
| X3 | Codex | Refresh race when opening the new chat | VALID | `waitForItem()` |
| X4 | Codex | A 50 cap hides older archived chats | VALID | D9: no cap, as `listPlans()` lists all archived plans |
| X5 | Codex | `appStatus()` not in this checkout | PARTIALLY VALID — it comes from 230104, which merges first by the Waits-for chain | Step names it "find by name"; test bullet |
| X6 | Codex | Error path if the send throws after the file write | VALID | Step 3: `try`, remove file, rethrow to the handler's 500; other write errors as `jumpConfirm()` |
| X7 | Codex | Record manual browser and Shipyard results | VALID | Browser test says the run report records each result |

Findings only one validator raised: C1, C2, C3, C4, C8, C9, C10, C11, C12 (Claude); X1, X2, X4, X6 (Codex). Both: refresh race (C7/X3), appStatus (C5/X5).

## Validation response

All blocking findings of both reports were applied to the plan. No finding needed an owner decision: each fix follows an existing pattern (`listPlans()` for archived items, `jumpConfirm()` for the write errors, `bgTrack` for "working"). Owner-facing additions: D13 (project chats start in "Ask before edits") and D14 (a typed `/skill-1-plan` is taken out).
