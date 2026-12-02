# Validation round 2 — 20261202-213119-upgrade-stale-event.md

- Claude (`plan-validator`): ON — APPROVE WITH CHANGES, no blocking issues (`-validation-claude-2.md`)
- Codex (`validate-plan`): ON — NEEDS REWORK (`-validation-codex-2.md`)

## Regressions (step a, round 1 edits)

- None. The round 1 hunks do what F1–F12 asked. Citation drift (not a regression of the edit): `main` moved, so the round 1 line numbers `server.mjs:1132-1135`, `1193`, `2217` and `app.js:782`, `862-863` are now `1139-1140`, `1198`, `2222`, `786`, `866-867` (fixed as F2-8 below).

## Findings

| # | Source | Section | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- | --- |
| F2-1 | Codex B1 | Blocking | One saved key cannot keep "at most one event per PR and hash" for A → B → A; a temporarily unreadable run or status clears the key, so the event repeats. | PARTIALLY VALID | `upgrade-run.mjs:101-107` (`writeStatus()` rewrites in place, so a read mid-write gives `run = null`, which the round 1 rule cleared). A → B → A: the reference `notedTip` keeps only the last value too; a templates revert is rare. | Step 1 now clears only on a confirmed non-stale state and keeps the key for every unknown input (run null, status missing / no hash, bad run hash). A → B → A stays one new event, written in Context, step 2 tests and the step 13 doc sentence (no "per PR and hash" promise). No hash history (deviation from the reference not justified). |
| F2-2 | Codex B2 | Blocking | A missing `run.hash` reads as a changed hash; the hash also changes when the answers change, not only the templates. | VALID | `render.mjs:28-31` ("hash != saved means the templates or the answers changed"); plan step 1/9 had no `run.hash` check | Step 1 and step 9 require 16-hex `run.hash` and current hash; Goal, event line (step 7, 8), notification (step 6), page sub (step 9), Browser test say "the templates or the answers changed"; tests for a missing run hash. |
| F2-3 | Codex N1 | Should fix | The changelog validation is not in How to verify. | VALID | `changelog.d/AGENTS.md:9` | Added `node .claude/scripts/changelog-validate.mjs --base origin/main`. |
| F2-4 | Codex N2 | Should fix | "At the next watcher tick" ignores the async status refresh. | VALID | `server.mjs:1139-1140`; the busy rule of step 4 | Goal example reworded. |
| F2-5 | Codex N3 | Should fix | The notification is sent after the event write, so the test can race. | VALID | `server.mjs` step 7: `addEvents()` before the `notifyMac` loops | E2e step 3 waits with `until()` for the notification line. |
| F2-6 | Claude S2 | Should fix | Plan 100002 changes `notifyMac()` to `notifyMac(proj, …)`, and its page test refuses other forms. | VALID | `.plans/20261130-100002-mute-per-project.md:62,111,157` | Context names it; step 6 uses the `proj` form when 100002 merged first. |
| F2-7 | Claude S3 | Should fix | Plan 100003 (fleet waves) will start upgrade runs by itself. | VALID | `.plans/20261130-100003-fleet-waves.md:34` | Context names it; no wording change. |
| F2-8 | Claude S1 | Should fix | Line numbers 4–7 lines off. | VALID | `server.mjs:1139`, `1198`, `2222`; `app.js:786`, `866` (grep) | Citations updated in Deviations and Breaking changes. |
| F2-9 | Claude S4 | Should fix | The docs list of server notifications (`docs/plans-dashboard.md:358`) does not get the new one. | VALID | `docs/plans-dashboard.md:358` | Step 13 adds the case to that paragraph. |
| F2-10 | Claude S5 | Should fix | The page does not read `?upgrade=`; a click opens the plain dashboard. | PARTIALLY VALID | `app.js:1093,7872-7898` read `sel`, `settings`, `scout`, `checklist`, `tour`, `guide` only | Step 6 says so: the query is only the notifier group key; the dashboard shows the run strip row. No new handler (scope). |
| F2-11 | Claude S6 | Should fix | "↻ start again" shows only with `issuesUrl`. | PARTIALLY VALID | `app.js:811` | Browser test notes it; a project with an upgrade PR has a GitHub remote. |
| F2-12 | Claude S7 | Should fix | E2e step 6 cannot fail. | VALID | plan e2e step 6 (round 1 text) | Step 6 gives the no-bootstrap repo `upgnoboot` a stale status file and an open PR. |
| F2-13 | Claude S8 | Should fix | E2e step 4 does not re-check the notification count. | VALID | plan e2e step 4 | Step 4 asserts one notification line too. |
| F2-14 | Claude edge | Edge case | A PR outside the read PR list never gets an event; a gh outage can give one false event. | VALID (accepted limits) | `server.mjs:1198`, `2222` | Written under Deviations → Known limits. |

Found by one validator only: F2-1 to F2-5 (Codex); F2-6 to F2-14 (Claude). Found by both: none. Raised before: 0 (F2-1 extends round 1 F1 with new evidence `upgrade-run.mjs:101-107`; not the same finding).

## Validation response

```text
Plan .plans/20261202-213119-upgrade-stale-event.md, round 2.

Applied:
- F2-1 (Codex, partial): upgradeStale() clears the key only on a confirmed non-stale state; every unknown input keeps it. A -> B -> A gives one new event, like notedTip; docs no longer promise "per PR and hash".
- F2-2 (Codex): 16-hex run.hash required in the helper and the page; all texts say "the templates or the answers changed".
- F2-3..F2-5 (Codex): changelog-validate in How to verify; Goal timing reworded; e2e waits for the notification.
- F2-6..F2-14 (Claude): sibling plans 100002 and 100003 in Context; line numbers updated; docs notification list; ?upgrade= behaviour stated; issuesUrl note; e2e step 6 can fail; step 4 counts notifications; known limits written.

Not applied:
- F2-1 hash history per PR: not justified against the reference pattern (notedTip keeps one value).
- F2-10 page handler for ?upgrade=: out of scope.
```
