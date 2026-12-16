# Validation round 2: 20261216-102609-worker-job-status-terminal.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)
- Regressions from round 1 edits (diff pre-round-1 → pre-round-2): none. Both validators confirm the round 1 fixes are in place.

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | `treeOf()` takes every `.test.*` argument: the `sh -c` glob and the `node --test` file list show, not the running file (package.json test script) | VALID | One-file rule: exactly one test-file argument and no `*`; unit test with the sh and parent lines |
| F2 | Claude (blocking) | The command test job has no `os`: a Linux test worker refuses it (`needs macos`, worker.mjs `job.os !== 'any'`) | VALID | Job gets `os: 'any'` |
| F3 | Codex (blocking), Claude (should fix) | Totals are summed across parts and replace counts of all parts; `[check-slot] failing in part` clears the repeat list | VALID | Counts and totals per part (part start `[check-slot] shard i/n exit c`); `failing in part` sets `inSummary`; mixed-totals and repeat-list tests |
| F4 | Codex (blocking) | The final drain comes after the stopped branch removes `outFile` | VALID | Drain right after the child ends, before the stopped branch; stopped-job test with counts |
| F5 | Codex (blocking), Claude (should fix) | A read with no progress can loop forever | VALID | `readAll()` ends on a zero-byte read and keeps the offset; tests with a hook and a cut file |
| F6 | Codex (blocking) | `changelog-validate.mjs` is not in the AGENTS.md Commands table | PARTIALLY VALID | The rule is in `changelog.d/AGENTS.md` and `/changelog-entry` runs it; the How to verify line now uses `grep` on the entry |
| F7 | Codex (non-blocking) | Paths with spaces are not found | VALID | Limitation stated in the decision |
| F8 | Claude (should fix) | Status lines in `wait` and `done` phases not stated | VALID | Decision added (intended) |
| F9 | Claude (should fix) | `shas.subA` needs `FILE_ENV` | VALID | Test names `env: { ...FILE_ENV }` |
| F10 | Claude (should fix) | First test: end anchor, joined array, 600 ms flaky | VALID | No end anchor, joined array, `FAKE_SLEEP=1500` |
| F11 | Claude (should fix) | Delayed-`ps` test may not hit the race | VALID | The hook waits until `runJob()` resolved |
| F12 | Claude (should fix) | `drain()` outside test phase | VALID | Only a size compare outside phase `test` |
| F13 | Claude (should fix) | `--bench off` when worker-speed-score merges first | VALID | Merge note extended |

Only Claude found F1, F2, F8 to F13. Only Codex found F4, F6, F7.

## Validation response

12 findings valid, 1 partially valid; all applied to the plan (Context, Decisions taken for the owner, Steps 1, 6, 7, Tests, How to verify). No owner decision needed.

## Final edits check

`diff -u pre-round-2 plan`, each hunk read against its finding; citations (check-slot.mjs `printParts()`, worker.mjs stopped branch after the `fd` close, `FILE_ENV` in warm-folders.test.mjs) opened again. One problem found and fixed: the stopped-job test used a default job (`parts: 1` on the 3-shard fake suite), whose output is buffered by check-slot.mjs, so the counts would be 0; the test now uses `job(shas.main, { part: 1, parts: 3 })` (Tests → End-to-end tests). Unresolved problems: none.
