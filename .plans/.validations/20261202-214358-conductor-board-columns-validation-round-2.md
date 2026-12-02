# Validation round 2: 20261202-214358-conductor-board-columns.md

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-2.md`, APPROVE WITH CHANGES)

## Regressions (round 1 edits)

- R1 (found by Codex): the round 1 unit test "199 issues, 2 pull requests → `full: false`" contradicts round 1's own D3 (199 + 2 = 201 `gh` items → `full: true`). Fixed: the fixture is now 198 issues + 2 pull requests (200 `gh` items) → `full: false`.

The round 1 diff was checked for citations, cross-references and propagation; Claude round 2 confirmed the cache, members, error texts, `maybe` and `PR_TTL` fixes agree across sections.

## Findings

| # | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | 199 + 2 test contradicts D3 | VALID (REGRESSION R1) | plan D3, unit tests | Unit test fixture 198 + 2 |
| F2 | Claude (blocking) | Test repos have no `origin` remote, so `issuesUrl` is empty and every board test gets 409 | VALID | 3b `test/conductor.test.mjs:541-550` (`world()` makes only `.plans`), `apps/dashboard/server.mjs:209-217`, `:249` | Tests: `world()` option `remote: true` (`git init`, `git remote add origin https://github.com/example/<name>.git`), `makeRepo()` pattern |
| F3 | Claude (blocking) | All cases share group `cd-bd`: cache and `gh` log leak between cases | VALID | plan D5 cache key, fake `gh` folder per cwd | Tests: one group per case, `cd-bd` stands for it |
| F4 | Codex | Reference section puts `validBoard()` in `board.mjs` | VALID | plan Reference vs Affected files / Wiring | Reference implementation |
| F5 | Claude | Conductor parent entry 3 and the struck-through decision still say "no priority columns" | VALID | `.plans/20261129-172836-conductor-parent.md:36`, `:42` | Step 7, Affected files |
| F6 | Claude | `maybe` expression not written out | VALID | 3c D18 `sprintOverlaps` gives `{ name, status }` only | Step 3 `overlapsOf` computes `maybe` from `others` |
| F7 | Claude | `parseRef()` null not guarded | VALID | 3c Step 1 `parseRef` → `… or null` | Step 3: null → no `alsoIn` |
| F8 | Claude | Board-spelling `"` check can never trigger | VALID | input check runs first; the match ignores case only | Contracts, Step 3 drop the dead check; test bullet replaced |
| F9 | Claude | No test for 409 `no GitHub repo` | VALID | plan Contracts | Tests "No GitHub repo" |
| F10 | Claude | `priority`/`size` keys in real `item-list` JSON not verified | INVALID | Context records the owner's hand check on 2026-12-02 (Priority and Size single-select fields), and the shown item shape already gives the `Status` field under the lower-case key `status`; a missing key gives null (D4), never an error | none |
| F11 | Claude | A deleted project root gives "gh is not installed" | INVALID | same `gh()` / `ghProblem()` behaviour as the triage and PR reads today (`server.mjs:2163`); not new in this plan | none |
| F12 | Codex (edge) | `ghProblem()` can return sensitive text to the caller | INVALID | existing pattern for every `gh` read (`server.mjs:2163`), local-only route (Endpoint access), `gh` does not print tokens | none |
| F13 | Codex | Sprint interfaces and live `gh` output not verifiable before 3c merges | RAISED BEFORE (round 1, F6) | Step 0 stops with `BLOCKED` when a base symbol is missing | none |

Only Codex: F1, F4, F12, F13. Only Claude: F2, F3, F5–F11.

## Validation response

Applied: F1–F9. Rejected: F10–F12. Raised before: F13. No owner decision needed.

## Final edits check

`diff -u pre-round-2 plan`: each hunk does what its finding asked. Checks: no step numbers changed; no `file:line` in the edited hunks; propagation of F3 (the test bullets name `cd-bd`, so the Tests intro now says `cd-bd` stands for the case's group), of F8 (Contracts and Step 3 both drop the dead check, and the Routes test keeps the `"` case), and of F5 (Step 7 and Affected files).

Fixes made in this check:
- Tests, End-to-end: `cd-bd` stands for the group of each case (propagation of F3).
- Tests, End-to-end: removed the blank line that split the "No GitHub repo" bullet from the list.

Unresolved: none.
