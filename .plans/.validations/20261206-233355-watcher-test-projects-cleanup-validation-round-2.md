# Validation round 2: 20261206-233355-watcher-test-projects-cleanup.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `.plans/.validations/20261206-233355-watcher-test-projects-cleanup-validation-claude-2.md`
- Codex: ON — NEEDS REWORK — `.plans/.validations/20261206-233355-watcher-test-projects-cleanup-validation-codex-2.md`
- Snapshot: `.plans/.validations/20261206-233355-watcher-test-projects-cleanup-pre-round-2.md`

## Check of the round 1 edits (step a)

`diff -u …-pre-round-1.md …-pre-round-2.md`: each hunk does what its round 1 finding asked. Citations: the restart test is still the last match of `'(api1|web1|api7|web7)'` (`apps/dashboard/test/watcher.test.mjs`, test "a restart keeps the state: …"); `registry()` still has its `catch { return []; }`. Cross-references: "steps 1 and 4" (Context) and "step 4" (Tests, Load) point at the right steps after the renumbering. Propagation: the 58 % number is in the Goal and the parent plan item; the Affected files line of `docs/roadmap.md` was made to match step 7 before this round's snapshot. Regressions: 0.

## Findings

| ID | Source | Section | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | Step 4 | `fail` 0 alone does not prove a good run: `rowOf()` gives 0/0 when counts are missing, and `why` names a spawn error, signal or missing output | VALID | `scripts/test-cost.mjs` `rowOf()`: `pass = c ? c.pass : 0, fail = c ? c.fail : 0`; `why` | Step 4 passes only with exit 0, empty `why`, `pass` ≥ 185 and `fail` 0 |
| F2 | Codex (blocking), Claude (should fix) | Step 5 | A test run alone does not prove the cause: many tests read the state of earlier tests | VALID | "/api/events: oldest first, …" appends to and reads the `web1` events of the first test | Step 5 never runs one test alone; it reruns the whole file in order; a failure that repeats is fixed or BLOCKED; one that does not repeat is a load failure under Open items |
| F3 | Claude (should fix) | Step 5 | `--test-name-pattern` is a regular expression; names hold `(`, `)`, `.` | VALID | test names in the file | Gone with F2 (no single-test run) |
| F4 | Claude (should fix) | Step 5 | Missing case: the last test and another test fail, but the last test names projects that the failed test does not remove | VALID | — | First bullet of step 5: a project that no failed test removes is a leak |
| F5 | Claude (should fix) | Step 7 | The parent plan edits (item 3, item 5) are not on `origin/main`; the run starts from `origin/main` | PARTIALLY VALID | `git status`: the parent plan is modified in the main checkout; the conductor pushes plan files with this plan | Step 7 writes item 3 in full whatever its text is, takes the plan count from the parent's list at that time, and changes no other item; the "5 plans now" claim is gone |
| F6 | Claude (note) | Goal | "test 36 of 184" has no command | VALID | — | The Goal names the `node -e` count and the TAP run |
| F7 | Codex (should fix) | Context | The `gh` counts cannot be checked later | INVALID (already handled) | Round 1 F6: the plan names the commands and says the temp folder is deleted; steps 1 and 4 measure again into the run report | No change |
| F8 | Codex (note) | — | Its sandbox did not list the `AGENTS.md` files | INVALID (no plan defect) | Claude read `apps/dashboard/AGENTS.md` and `changelog.d/AGENTS.md`; the plan touches no other folder with rules | No change |

Found by one validator only: F1, F7, F8 (Codex); F3, F4, F5, F6 (Claude). Both: F2.

## Validation response

6 of 8 findings applied (F1–F6), 2 rejected with evidence (F7, F8). No owner decision. This is round 2 of `--max-rounds 2`, so no round 3: the final edits check below ran.

## Final edits check

`diff -u …-pre-round-2.md <plan>`:

- Steps 4 and 5 (F1–F4): the hunks do what the findings asked. Cross-references: step 4 → "go to step 6" is right (step 6 is the `apps/dashboard/AGENTS.md` rule); Tests → "step 4" and "step 5" match. No `--test-name-pattern` and no "alone" run is left (`grep -n -E "name-pattern|alone"`: only the line that forbids it).
- One fix made in this check: step 4 said `pass` 184 or more; with the new last test the file has 185 tests. Changed to "185 or more (184 today plus the new last test)" (Steps, step 4).
- Step 7 (F5): the item text names only facts of this plan; no other item changes.
- Goal (F6): the count command is named.
- Unresolved problems: none.
