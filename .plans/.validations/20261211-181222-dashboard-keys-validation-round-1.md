# Validation round 1 — 20261211-181222-dashboard-keys

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES, 1 blocking)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK, 5 blocking)
- Regressions: none (first round)
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | `chatsModel()` rows (plan 3) have no `lead` or `sprint` field, and sprint leads are nested in `sprints[].leads` | VALID | D1 walks conductors, `sprints[].leads`, chats; D2 defines the item `{ kind, key, group, project, lead, sprint }` and how it is built; step 1 checks the merged shape; unit test with a nested lead |
| F2 | Claude + Codex (blocking) | `keys.js` calls `chatGroups()` but does not import it | VALID | step 3 imports; wiring table; page check |
| F3 | Codex (blocking) | the plan builds Q1 / Q2 before the owner answers and step 10 would record recommended options as owner decisions | PARTIALLY VALID: the conductor asked for the questions in the plan; the fix is a launch gate, not removing the steps | "Launch only after Q1 and Q2 are answered" bullet; step 10 records only answers; parent open decision says the same |
| F4 | Codex (blocking) | the palette fallback for Windows and Linux does not exist | VALID | D6: a `nextask` palette action; page check |
| F5 | Codex (blocking) | the browser test writes before the ownership check | VALID | check `/api/state` roots before the first `dash.mjs` call |
| F6 | Claude | `dash.mjs ask` needs `--port` | VALID | Browser test |
| F7 | Claude | duplicate lead keys can stick `nextAsk()` | VALID | D1 "each key once"; unit test |
| F8 | Claude + Codex | `visiblePlans()` applies the plan search `#q` | VALID | D1 uses a scope and archived filter; browser check |
| F9 | Claude | `showChats()` would hide an open Chats view (plan 3 `sideClick`) | VALID | D7; step 5; page check |
| F10 | Codex | the doc check is one-way | VALID | the test checks both directions |
| F11 | Codex | the ✕ of the sheet and the focus | VALID | browser check (a `<dialog>` gives the focus back natively) |
| F12 | Claude | Goal wording about tooltips | NOT APPLIED: the Goal says "the buttons … name their key", which stays true; no behaviour change | none |
| F13 | Codex | recheck plan 3 exports after its merge | VALID as a concern; step 1 now says so | none more |

## Validation response

All blocking findings were accepted (F3 partly). No new owner question; Q1 and Q2 stay open for the owner.
