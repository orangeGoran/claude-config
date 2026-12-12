# Validation round 1: 20261212-210942-sprint-tracking-issue

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round of the run)

## Findings

| ID | Raised by | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex + Claude | A paused sprint alone builds no state, so its issue is never made or edited | VALID (blocking) | `activeSprints()` filters `status === 'active'` (routes.mjs `activeSprints`); watcher.mjs builds `st` only from it | `needsState` takes active or paused sprints with no errors; watcher test "a paused sprint alone" |
| F2 | Codex | The 100-newest search cannot prove that no issue exists | VALID (blocking) | plan step 5 old text | D3 rewritten: pending record, `since` start time, max 10 pages, every group repo, incomplete search → no create; unit + watcher tests |
| F3 | Codex | A broken record file reads as empty; after a reorder the search looks in the wrong repo | VALID (blocking) | old `loadIssues` "a bad file gives {}"; D2 repo only | D11 (broken file stops the group); the search reads every group repo; unit tests |
| F4 | Codex | No fence right before each GitHub write | VALID (blocking) | `fence()` in watcher-notify.mjs throws `LOST_LOCK`; the plan fenced only the save | `ctx.fence()` before each POST and PATCH; stub-ctx unit test |
| F5 | Claude | `anyOpen(group)` has no sprint list; two signatures disagree | VALID (blocking) | Mirror said `{ load, file }`, step 5 `{ dir, savedOf, marksOf }` | `anyOpen(group, list)`; one signature `{ dir, savedOf, marksOf, timesOf }` everywhere |
| F6 | Claude | Body built from caches that are not loaded yet (PR lists, question reads) → wrong body after each restart | VALID (blocking) | `prsFor()` gives `{}` with no entry (gh-lists.mjs); apps/dashboard/AGENTS.md "A watcher event never comes from a cached value that can be old" | D10: no write while `ctx.prLists` or `ctx.questionLists` entries are missing or failed; CTX getters exist |
| F7 | Codex | Mirror signature differs from step 5 | VALID | same as F5 | fixed with F5 |
| F8 | Codex | Real GitHub behavior is checked only by hand | VALID (note) | fake gh runs no jq | Harness constraints names it |
| F9 | Claude | The conductor-delivery watcher test cannot fail | VALID | watchTick wraps `sprints.tick` in try/catch; `ctx.gh` never throws | test removed; replaced by stub-ctx test "a gh failure does not throw" |
| F10 | Claude | routes-sprints tests do not read the new file; fakeCtx lacks keys | VALID | routes-sprints.test.mjs "SPRINTS_NEEDS is complete" reads SRC + BRANCH_SRC | step 6 and Affected files add the test change |
| F11 | Claude | A gone issue is read again each tick | VALID | old D6 | `gone: true`, no more calls |
| F12 | Claude | The ended sprint's checkpoint state is deleted before the last body | VALID | routes.mjs `sprintTick` drops ended state first | sync runs before `checkpointStep()` |
| F13 | Claude | `issueRepo` projects need `root` | VALID | `ctx.gh()` uses `proj.root` as cwd | projects are `ctx.allProjects()` items with `root` |
| F14 | Claude | Where `unclear` and `info` questions go | VALID | `ticketQuestions()` states | D7: unclear under Open with note, info not listed |
| F15 | Claude | Browser test command must start with `DASH_PORT=` | VALID | AGENTS.md Commands row | command written out |

Found by only one validator: Codex F2, F3, F4; Claude F5, F6, F9 to F15. Both: F1.

## Validation response

All 15 findings are valid; all fixes are in the plan. No owner decision was needed: each fix is a safe engineering choice (D10, D11 added under "Decisions taken for the owner"). The step list got one new step (8, the stub-ctx unit tests); steps 8 to 11 became 9 to 12.
