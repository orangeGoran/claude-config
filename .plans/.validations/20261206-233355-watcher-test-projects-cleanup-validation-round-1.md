# Validation round 1: 20261206-233355-watcher-test-projects-cleanup.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `.plans/.validations/20261206-233355-watcher-test-projects-cleanup-validation-claude-1.md`
- Codex: ON — APPROVE WITH CHANGES — `.plans/.validations/20261206-233355-watcher-test-projects-cleanup-validation-codex-1.md`
- Snapshot: `.plans/.validations/20261206-233355-watcher-test-projects-cleanup-pre-round-1.md`
- Regressions from the previous round: none (first round).

## Findings

| ID | Source | Section | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Steps 1, 5 | `uptime` has no allow rule for a headless run | VALID | `grep -n uptime .claude/settings.json .claude/scripts/auto-pipeline.sh` → no match | Dropped `uptime`; the run writes "load average: not measured"; new decision bullet |
| F2 | Codex (blocking) | Step 4 | test-cost prints no test names, so a failure cannot be compared with the baseline | VALID | `scripts/test-cost.mjs` `rowOf()` keeps only counts and `why` | Step 4 is the test-cost "after" run; new step 5 runs `node --test` only on a failure, and sorts each failure (leak, follow-on, broken by the change, load) with a `--test-name-pattern` rerun |
| F3 | Codex (blocking), Claude (should fix) | Step 3 | `registry()` gives `[]` on a missing or broken file, so the guard can pass with no check | VALID | `watcher.test.mjs` `registry()` → `try { … } catch { return []; }` | Step 3 reads `JSON.parse(readFileSync(regFile(), 'utf8')).projects` with no fallback and asserts an array; decision bullet and Tests updated |
| F4 | Claude (should fix) | Step 4 | A test that removes its projects at the end of its body leaves them when it fails; the guard then names them, and the old step 4 would add `unregister()` to it | VALID | e.g. "an old PR and a reused branch …" ends with `unregister(['api3', 'web3']);` | Step 5 calls it a follow-on failure; decision bullet: no move to `finally` |
| F5 | Claude (should fix) | Goal, Decisions | Numbers: mute test is ~33 tests after the restart test (not ~100); 148 tests after it (not 160) | VALID | `node -e` count of `^test('` lines: restart test 36, mute test 69 (178 single-quote names of 184) | Fixed in Goal example and the decision bullet |
| F6 | Claude, Codex (should fix) | Context | The `gh` counts and registry samples do not name their command | VALID | — | Context names the sampling loop and the `node -e` line count; added the final sample (test 175: 4,412 of 7,584, 58 %) and the TAP result (184 pass, 1,616 s); the Goal and the parent item use 58 % |
| F7 | Codex (should fix) | Step 6, Goal | "two gh reads on each tick" is not unconditional: a running refresh is reused | VALID | `watchTick()`: `if (c && c.loading) await c.loading;` | "usually 2 reads"; the rule text says "each read starts `gh`" |
| F8 | Claude (should fix) | Step 7 | `docs/roadmap.md` already says "plans 2 to 4 are not written yet", wrong today | VALID | `docs/roadmap.md` "Parallel runs" line | Step 7 writes the current state of every plan from the parent plan |
| F9 | Claude (should fix) | Steps 4, 5 | Two whole-file runs of ~25 min each | VALID | — | Merged into F2: the `node --test` run happens only on a failure |
| F10 | Claude (note) | Decisions | The open plan `20261206-210252-dashboard-routes-github` also runs the file | VALID | its lines 58, 137 | Added to the list; still only runs it |
| F11 | Claude (note) | Affected files | Plan 2 changes a line near the new rule line | VALID | #57 step 8 | Noted in Affected files |
| F12 | Codex (note) | Context | Issue #69 not verified | VALID (already checked) | `gh issue view 69 --repo orangeGoran/claude-config` read in the planning chat | Decision bullet cites it |

Found by one validator only: F1, F4, F5, F8, F9, F10, F11 (Claude); F2, F7, F12 (Codex). Both: F3, F6.

## Validation response

All 12 findings are valid; fixes applied to the plan. No owner decision needed. Blocking fixes accepted this round: F1, F2, F3 → round 2 runs.
