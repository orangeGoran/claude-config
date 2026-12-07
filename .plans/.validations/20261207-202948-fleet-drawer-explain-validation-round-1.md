# Validation round 1 — 20261207-202948-fleet-drawer-explain

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round).

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | both | A current wave with templates not ready is held (`held = !t.ready || t.hash !== wave.hash`, `routes/fleet.mjs`), but the plan's held rule covered only a different hash | VALID (blocking) | Rule 3 now tests `!f.ready` for any hash, before the older-hash rule; test case added |
| F2 | both | `templatesHash` can be null; slicing it throws | VALID (blocking) | New `fleetShort()` gives `'?'`; every hash text uses it; unit + drawer tests |
| F3 | both | Canary-PR count used members − 1; `judge()` counts only `waiting` members other than the canary | VALID (blocking) | Rule 8 uses the `judge()` count; rejected-canary test |
| F4 | Claude | Browser cases (b)/(c) cannot run headless: worktree templates not ready, no git-init allow rule, server command must start with `DASH_PORT=` | VALID (blocking) | Browser test uses the main checkout's committed templates via `DASH_WAVE_TEMPLATES`, command starts with `DASH_PORT=`, test HOME in the worktree, no git init |
| F5 | Codex | Fallback canary rule said "runs" for merged/same/skipped/failed/closed | VALID (blocking) | Rules 9–12 per canary state |
| F6 | both | Older-wave and Start wave texts promised the next tick; the new wave waits for status checks and needs the watcher dashboard | VALID (blocking) | Texts reworded; Context fact added |
| F7 | Codex | Block reason and collector answer were dropped | VALID (blocking) | They keep their own lines; old escaped-reason assert stays |
| F8 | Codex | No `self` row in the fixture | VALID (blocking) | Fixture gets `cc` with `self` |
| F9 | Codex | `--test-name-pattern` after the file | VALID (blocking) | Moved before the file |
| F10 | Codex | Missing `- **Parent**:` header | VALID (blocking) | Header added; parent plan lists this plan |
| F11 | Codex | Intro says "every project" | VALID | Intro qualified |
| F12 | Codex | Scope says page only, but `FLEET_ACTIONS` moves | VALID | Goal and Wiring updated |
| F13 | Codex | Templates fixture must be on `origin/<base>` | VALID | Covered by F4 fix (main checkout templates) |
| F14 | Claude | `not-in-wave` help text incomplete | VALID | Text covers no wave and not-checked status |
| F15 | Claude | Rule 6 promised another canary when none is left; null canary guard | VALID | Rule 6 has three variants |
| F16 | Claude | A `pr` canary with no number fell through | VALID | Rule 8 no-number variant |
| F17 | Claude | Wave line dropped the canary name | VALID | Canary name kept |
| F18 | Claude | Help texts not escaped; `title="undefined"` | VALID | `fleetTip()` with `escA`, `esc` in the fold |
| F19 | Claude | `.sc-*` rules are not nested under `.setup.sc` | VALID | Deviation reason corrected |
| F20 | Claude | Fold may fire `toggle` on an `innerHTML` open (not verified) | INVALID for this plan | Same pattern as Scout, which works; the browser test checks the fold keeps its state after a reload |
| F21 | Claude | No scroll keep across the 5 s reload | VALID | Step 4 mirrors `renderScout()` |
| F22 | Claude | Test retypes member states and stages | PARTIALLY VALID | Non-member states come from `fleetRows()`; member states/stages have no export to import, and adding exports only for a test is scope creep — kept as listed in "Shapes" |
| F23 | Claude | How to verify misses `fleet.test.mjs`, `routes-fleet.test.mjs` | VALID | Added |
| F24 | Claude | Port 4899 has none of the cases | VALID | "Before" is one layout shot; "after" is checked against the expected texts |
| F25 | Claude | Step 4 too big | VALID | Split into Steps 4 and 5; later steps renumbered |

Only Claude found F4, F14–F25 (except F23 partly). Only Codex found F5, F7–F13.

## Validation response

All blocking findings of both reports are fixed in the plan. F20 is rejected with evidence (the Scout fold uses the same code and works). F22 is partly applied.

Parent plan changed: `.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md` (lists this plan under "Owner wishes for phase 3").
