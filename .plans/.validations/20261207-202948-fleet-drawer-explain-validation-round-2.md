# Validation round 2 — 20261207-202948-fleet-drawer-explain

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex: ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 (diff of pre-round-1 → pre-round-2): 0. Step references (Step 4, Step 7) and renumbering checked; the round 1 fixes reached Goal, Context, Wiring, Steps, Tests, Browser test and How to verify.

## Findings

| ID | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude | Browser test uses `git worktree list` and a curl read of `templatesHash`, with no allow rule | VALID (blocking) | `git rev-parse --path-format=absolute --git-common-dir`; hash read from the `title` of the templates `<code>` |
| F2 | Codex | Paused-line check reads `t.next` when `t` is null (no wave) | VALID (blocking) | Guard `!(t && …)`; drawer tests for paused and unpaused no-wave answers |
| F3 | Codex | Null-canary and same/skipped rules ignore adoption, all-unchanged and none-left outcomes | VALID (blocking) | `canaryNext()` with four outcomes mirroring `stepWave()`; rule 11 reuses it; tests |
| F4 | Codex | `collect` rule ignores a recorded collector start | VALID (blocking) | Rule 14 has two variants; tests |
| F5 | Claude | Paused hides blocked and canary-PR texts though `judge()`/Retry/Next still work | VALID | Rule 5 appends the rule 6 / rule 8 text; tests |
| F6 | Claude | Step 7 said four exports; there are five | VALID | Five named |
| F7 | Claude | Made-up roots that do not exist show `self` | VALID | Roots made with `mkdir`; members come from the fleet file; case (a) checks `self` (folders in the worktree share its git folder) |
| F8 | Claude | `rm` / `kill` of the test home and server | PARTIALLY VALID | Test home stays unstaged in the worktree (no `rm`); stop by PID stays (hard rule) |
| F9 | Claude | "project(s)" text | VALID | Singular and plural written out; asserts updated |
| F10 | Claude | Rule 7 promises a pick that may not come | VALID | Same fix as F3 |
| F11 | Claude | `.fl-sub` copies only half the CSS | VALID | Font size of `.sc-sub` added |
| F12 | Claude | Wrong reason for adding `cc` to the state list | VALID | Reason corrected |
| F13 | Codex | Null hash labeled "older" | VALID | "templates hash unknown" label |
| F14 | Codex | Browser fixture shapes, reload and ownership check unspecified | VALID | Shapes section named, per-case write + 5 s reload, `/api/state` root check |

Only Claude found F1, F5–F12. Only Codex found F2–F4, F13, F14.

## Validation response

All findings are applied (F8 partly). This was round 2 of `--max-rounds 2`, so the edits were checked by the final edits check below, not by a third round.

## Final edits check

- Diff of `-pre-round-2.md` → the plan read hunk by hunk. Each hunk does what its finding asked.
- Fixed: Step 3 named the null-hash label edge case twice; the duplicate was removed (Steps section).
- Citations: `ownRepo()` and `issuesUrlFor()` in `apps/dashboard/server.mjs`, `stepWave()` / `judge()` / `pickCanary()` in `apps/dashboard/fleet.mjs`, `renderScout()` scroll keep in `apps/dashboard/page/app.js` opened again — they match.
- Cross-references: Step 4 and Step 7 references still point to the right steps.
- Unresolved problems: none.
