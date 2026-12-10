# Validation round 2 — 20261210-144631-dashboard-lane-chip-and-switch.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK, 3 blocking)
- Regressions from round 1 edits (step a): 1. The chip change of F7 had not reached the Goal bullet and the "No Waits for on plans 2 and 3" decision ("shows the chips"). Fixed before the validators ran.
- Raised before: 0

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Lane POSTs not serialized; out-of-order answers can keep the old pick | VALID | `fastLaneSaves()` in `page/js/fast-lane.js`: one chain per plan |
| F2 | Codex (blocking) | `post()` returns error answers (`page/app.js` `post()`), the handler swallowed failures | VALID | `ready()` gives false on `{ ok: false }` or a rejection; launch stops with an alert |
| F3 | Codex (blocking) + Claude | The bar launch (`#launchbtn`) does not wait | VALID | Both launch controls call `laneSaved()` |
| F4 | Codex | Reference says `fastLaunchOf(proj)` | VALID | `fastLaunchOf(script)` |
| F5 | Claude | A run with no Lane line shows the plan's `⚡ fast` | VALID | `fastLaneOf()` gives `full` ("no Lane line") |
| F6 | Claude | Tooltip after a full pick says "the plan is not fast" | VALID | `Launched as full (your pick, or a launcher without --fast).` |
| F7 | Claude | Names break the plan's own "never only lane" rule; `/api/lane` next to `/api/lanes` | PARTIALLY VALID | `/api/fast-lane`, `fastLaneValue`, `setFastLane`; the `plan-meta.json` key and the body field stay `lane` (scoped by their object), written in Context |
| F8 | Claude | 409 text not defined | VALID | Reader shape gets `text`; 409 uses it |
| F9 | Claude | `planLane()` differs from plan 3's `launch_lane()` | VALID | Same rule (only `- **Lane**:` lines, no fence rule); step 1 compares with the merged code; tests changed |
| F10 | Claude | Roadmap and parent item 4 after the move to `done/` | VALID | Step 15 uses the done path and "built", and updates parent item 4; Affected files |
| F11 | Claude | Docs: `Lane` has no effect for launchers | VALID | Step 14 |
| F12 | Claude | Launch e2e launcher rewrite needs `utimesSync()` | VALID | Test text |
| F13 | Codex (non-blocking) | 3c not merged | Already in step 1 | none |

Only Codex found F1, F2 and F4; only Claude found F5–F12; both found F3.

## Validation response

All blocking findings fixed. F7 partly: the two scoped fields keep `lane`, with the reason in Context. No finding needs an owner decision. The 3c branch question stays open for the owner.

## Final edits check

- Diff of round 2 read (`git diff --no-index` against `-pre-round-2.md`). Step numbers did not change; every `step <n>` reference still points at the right step.
- Fixed in this check: the reader shape `text` was missing from the `reportLane()` unit case and the `run.lane` state case (Tests). The `parseSprintLine()` mirror line still said "outside fences" (Reference implementation): now names the deviation. The browser test gets a check for "full, then ▶ Launch at once" (Browser test).
- Unresolved: none.
