# Validation round 1 — 20261130-100002-mute-per-project

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions: 0 (first round of the run)
- Raised before: 0

## Findings

| # | Source | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C1 | Claude (blocking) | Caller-count test: the definition `const notifyMac = (` has no `notifyMac(` text, so "count − 1" fails | VALID | Test asserts ≥ 3 matches and no `notifyMac(` without a project |
| C2 | Claude | `[data-pull]` / 📥 removed from `main` (a4248cb) | VALID (checked: only `[data-vscode]` left in `card()`) | Anchor on `[data-vscode]` |
| C3 | Claude | `#scopemenu` click listener is not async | VALID | Step 10 makes it async, bell branch returns first, no `hidePopover()` |
| C4 | Claude | Bell can lag: `refresh()` skips while ticking, `selectionLive()` holds the state | VALID | `muteSave()` sets `mute` on `state` and redraws the open menu at once |
| C5 | Claude / Codex B1 | Full read-change-write of the registry loses updates | VALID | New `POST /api/mute` (one sync load+save on the server); decision recorded |
| C6 | Claude / Codex S1 | A rejected fetch is not handled | VALID | `try`/`finally` in `muteSave()`, error text, buttons enabled again |
| C7 | Claude | A muted triage reader silences unmuted entries on the same repo | VALID | Triage call passes the first unmuted grouped entry of the repo; new test |
| C8 | Claude | `docs/plans-dashboard.md` "alerts still count every project" and `apps/dashboard/AGENTS.md` rule become wrong | VALID | Steps 16 and 17 |
| C9 | Claude | Parent plan and `docs/roadmap.md` still say "not written yet" | PARTIALLY VALID | Parent entry updated now by the plan author; `docs/roadmap.md` is the coordinator's edit (task brief), not a plan step |
| C10 | Claude | First watcher test: create roots with `makeRepo`, name the `oldText` restore | VALID | Done |
| C11 | Claude | Second watcher test: missing `RUNNING` report; unmute in two writes | VALID | Done (one registry write) |
| C12 | Claude (nit) | Arrow Down from a focused bell jumps to the first row | VALID, no change | Existing listener behaviour (`i < 0`); acceptable, Tab moves between bells |
| C13 | Claude (nit) | "Merged, but not pulled" is muted too | VALID | Named in Decisions |
| C14 | Claude (nit) | `Waits for` names a plan not yet written | INVALID for this plan | Expected: the sibling plan is written at the same time; the coordinator pushes them together |
| X1 | Codex (blocking) | Lost updates across bells, tabs, Settings, group form | VALID | Same fix as C5; `POST /api/registry` keeps the stored `mute`; concurrency test |
| X2 | Codex (blocking) | Stale Settings save restores an old mute | VALID | `POST /api/registry` ignores posted `mute`, keeps the stored one (by `_orig` or `name`); test |
| X3 | Codex (blocking) | Selection hold keeps the old state, so alerts continue | PARTIALLY VALID | Alerts: INVALID — `checkAlerts()` runs only on an applied state, which has `mute`. Bell display: VALID, fixed with C4 |
| X4 | Codex | grep checks are no gate | VALID | grep lines removed from How to verify; the tests are the gate |
| X5 | Codex | Conductor branch claim not verified | INVALID | Checked: the PR #21 diff has no `notifyMac` line; the page test also catches any later caller |

Only Claude found C1, C2, C3, C7, C8, C10, C11. Only Codex found X2 as a separate case and X4.

## Validation response

Applied: C1–C8, C10, C11, C13, X1, X2, X3 (display part), X4. Partly: C9 (parent only). Rejected with evidence: C14, X3 (alert part), X5. No owner question.
