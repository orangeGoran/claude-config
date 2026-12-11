# Validation round 2 — 20261211-175008-checklist-plan-peek-and-search.md

- Claude: ON (NEEDS REWORK) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK) — `-validation-codex-2.md`
- Regressions from round 1 edits: none (Claude confirmed F1–F21 landed and broke nothing; the step a diff check found no stale step reference)

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F22 | Claude (blocking) | Two `renderChecklist` harnesses (`dashboard-page-checklist.test.mjs`, `dashboard-page-layout.test.mjs`) would throw: new names not declared; the plan said "no change" | VALID — both cut `renderChecklist()` out of `panel.js` and declare its globals | Breaking changes, new step 17, Affected files, Tests (composing case) |
| F23 | Claude (blocking) | `[` `]` work only once: the repaint removes the focused button, keys bound on the dialog | VALID | D8, step 7: keys on the `document` listener; Browser test `]` ×3 |
| F24 | Codex (blocking) | A ledger answer that started before composition paints during it | VALID — `panel.js` paints after the await | D7, step 12: check again right before the paint; layout test |
| F25 | Codex (blocking) | An old plan-text read fills the cache of a later peek | VALID | D5, steps 5 and 6: one `Map` per peek, the read writes into its own `Map` |
| F26 | Codex (blocking) | Warning-card tables also call `sprintDetailHtml()`, so they would get peek links, against D3 | VALID — `sprints.js` warning card fold | D3, steps 2 and 3 (`peek` flag), test |
| F27 | Claude | A click on the scroll bar can close the sheet | VALID (likely) | D2, step 7: close only outside `getBoundingClientRect()` |
| F28 | Claude | Title rendered outside the `mdState.issues` swap; add `peek.js` to the swap check | VALID — `markdown.test.mjs` swap check | Step 5, step 17, Tests |
| F29 | Claude | The no-`altKey` text check would fail on the `/` branch | VALID | Tests: check only the `[`/`]` branch text |
| F30 | Claude | Say the `ckSearch` line goes into `ckSprintParts()` | VALID | Step 15 |
| F31 | Claude | One `GET /api/ledger` per search redraw | PARTIALLY VALID — same cost as a checklist click; named in D7, no design change |
| F32 | Claude | `data-peek-sprint=""` for a row with no sprint name | VALID | Step 2: no attribute when `sname` is '' |
| F33 | Codex (should) | Roadmap line count and state are stale | VALID — `docs/roadmap.md` says four plans; the parent lists five | Step 19 |
| F34 | Codex (edge) | A pending read when the plan leaves the list (no plan entry) | VALID | D5, step 5: `gen` rises at the start of every paint |

Only Claude: F22, F23, F27–F32. Only Codex: F24–F26, F33, F34.

## Validation response

All blocking findings are VALID and fixed in the plan. No owner decision needed. This was the last round (`--max-rounds 2`).

## Final edits check

- Read the diff `-pre-round-2.md` → plan. Each hunk does what its finding asked.
- Citations: the edited hunks cite functions and test names, no line numbers.
- Cross-references: steps 17 to 20 were renumbered; "step 17" in Breaking changes points at the harness step (checked with grep).
- Propagation: the harness change is in Breaking changes, Steps (17), Affected files, Tests and How to verify; the per-peek `Map` is in D5, steps 5 and 6 and the text checks; the `peek` flag is in D3, steps 2 and 3 and the tests; the `[` `]` move is in D8, step 7, the text checks and the Browser test.
- Fixes made in this check: none. Unresolved problems: none.
