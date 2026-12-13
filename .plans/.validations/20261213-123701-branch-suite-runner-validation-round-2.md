# Validation round 2: 20261213-123701-branch-suite-runner.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `20261213-123701-branch-suite-runner-validation-claude-2.md`
- Codex (validate-plan): ON — NEEDS REWORK — `20261213-123701-branch-suite-runner-validation-codex-2.md`
- Regressions from round 1 edits: none. The diff of round 1 was read: the citations it added exist (`ctx.longSprints`, `normalizeFailed`, `TEST_FILE_RE`, `tickServer`, `crossSiteReason`, `apps/dashboard/test/features.test.mjs`, `routes-watcher.test.mjs`); step numbers 1–14 are consistent; the fixes reached Contracts, Steps, Tests and Wiring. Claude round 2 confirms: "The round 1 fixes are correct and agree across all plan sections."

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| X1 | Codex | `running` saved only after setup and install; restart then has no PID | VALID | plan step 6 (round 1 text) | First write of `runJob` is `running` with phase `setup`; each child sets phase and PID; recovery per phase; tests |
| X2 | Codex | Failed `ls-remote` keeps old tips that can start a job | VALID | `apps/dashboard/AGENTS.md` "A watcher event never comes from a cached value that can be old" | `tipsOf` gives `ok: false`; no start; old tips for display only; `runNow` 502 |
| X3 | Codex | `noteChange` on adjacent results breaks across `stopped` | VALID | parent plan: one notification per turn | Saved `noted` per branch; `noteChange(noted, result)`; sequence tests |
| X4 | Codex | `normalizeFailed` 4th argument defaults to test files | VALID | `suite-mark.mjs` `normalizeFailed(root, name, testFiles, files = testFiles)` | `allFiles` = `git ls-files` passed as the 4th argument; test |
| X5 | Codex | Worktree ownership saved only at the end | VALID | plan step 4 (round 1 text) | `worktree` claim written before `worktree add`; half-made folder → prune, then `stopped` |
| X6 | Codex (should) | Browser test setup not reproducible | VALID | plan Browser test | Server command, HOME, registry file, fixture |
| X7 | Codex (edge) | Timeout or wrapper error is not a test failure | VALID | `unit-suite.md` Suite result rule (exit 1 only) | Exit other than 0/1 or a timeout → `stopped` |
| X8 | Codex (edge) | Queued request whose branch changed or is gone | VALID | — | Tip read again at start; gone or failed read → dropped |
| X9 | Codex (edge) | Restart during the flaky rerun | VALID | — | Covered by X1 (phase `flaky`) and X3 (`noted` stays) |
| C1 | Claude | Node 20/22 print TAP to a file: only `location:` lines | VALID | Node test runner default reporter for a non-TTY | `failedFiles` reads `location: '…'` lines; test |
| C2 | Claude | `NODE_TEST_CONTEXT` reaches the suite | VALID | `skills/bootstrap-project/scripts/collect-run.mjs:359` deletes it | Runner env drops it; test |
| C3 | Claude | Run now can clash with a leftover suite after a restart | VALID | plan step 7 (round 1 text) | `runNow` 409 for a saved live PID with no job |
| C4 | Claude | A `notifyMac` throw after the final write saves `stopped` | VALID | `notifyMac` → `fence()` can throw | `tell()` in its own try/catch after the write; test |
| C5 | Claude | `longSprints` includes proposed sprints | VALID | `features/sprints/routes.mjs` `longSprints` (status not `ended`) | Filter with `ctx.sprintsLoad(group)` (exists in CTX) to active or paused; test |
| C6 | Claude | Fetch place for an existing worktree unclear | VALID | `apps/dashboard/AGENTS.md` root lock rule | Fetch runs in the worktree |
| C7 | Claude | 2 h timeout counts the test line wait | VALID | `check-slot.mjs` waits in the same process | 4 h full, 1 h flaky |
| C8 | Claude | Red mark hidden in the ⋯ popover; muted projects unclear | VALID | `page/page.html` `#testLineBtn` inside `#hdmenu`; `#hdmenuBtn` | Mark on `#hdmenuBtn` too; muted projects excluded with `scopeMuted()` of `page/js/shell/scope.js`; `main.js` passes it (one name in the existing `initTestLine` call; file added to Affected files) |
| C9 | Claude | End-to-end details: committed files, flaky must fail again, own project for the off check | VALID | — | Fixture spelled out (`test/run.mjs`, `test/mode.txt`); own project for the off check |
| C10 | Claude (small) | Page test fakes; env switches from `ctx.ENV`; `--help` text; 4th argument | VALID | `server.mjs` `--help` text lists `DASH_WATCH_MS=<n>` | Env switches read from `ctx.ENV`; `--help` text step; 4th argument (X4) |

Found by one validator only: X1, X2, X3, X5, X6, X7, X8 (Codex); C1, C2, C3, C4, C5, C6, C7, C8, C9 (Claude). Both found: X4 = C10 (4th argument), X9 ≈ C3 (restart cases).

## Validation response

All 5 Codex blocking items are VALID and fixed. Claude had no blocking items; all its should-fix items are VALID and fixed. No finding needs an owner decision. Round 3 runs (accepted fixes from blocking findings).
