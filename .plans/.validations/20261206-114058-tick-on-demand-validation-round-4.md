# Validation round 4 — 20261206-114058-tick-on-demand

- Claude: ON (`20261206-114058-tick-on-demand-validation-claude-4.md`, APPROVE WITH CHANGES, no blocking issues)
- Codex: ON (`20261206-114058-tick-on-demand-validation-codex-4.md`, NEEDS REWORK)
- Regressions from step a (round 3 edits): one, fixed before the validators ran: step 14 had unescaped backticks inside an escaped code span (`launch queue: test delay`), which broke the Markdown of the docs row. Escaped; snapshot `-pre-round-4.md` taken again after the fix.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex B1 | The dash-push test waits for a `held` file that a post-merge hook writes during the watcher's pull; with no timer, no tick triggers it | VALID | `watcher.test.mjs` test "dash push: … a pull holds the root …" (`r.hook('post-merge', hold)`, `until(() => existsSync(held))`) | Step 11 "During a tick": a side effect that holds the tick → unawaited `tick()`, `until()` for the side effect, assertions, release, `await t` |
| F2 | Codex B2 | One `queueNext` boolean cannot track two scheduled follow-ups | VALID | `server.mjs` `queueTick()` `finally` can run twice before the first 0 ms callback | Step 8: `queueNext` is a counter (+1 when scheduled, −1 in the callback); waits use `> 0` |
| F3 | Codex B3 | A load process that starts after its parent exited reads the new parent as its baseline | VALID | `process.ppid` read inside the child | `busyCode(idle, parentPid)` with the expected PID written in; check at the start and in the loop; new test "parent was gone before it started" |
| F4 | Codex N1 | The roadmap line says "planned" although the run adds it at the end | VALID | — | Step 16: "is built" with the `.plans/done/` path; the parent plan item 1 gets the same; Affected files lists the parent plan |
| F5 | Codex N2 | Timing claims not verified in review | INVALID (no defect) | the plan measures them (steps 5 and 13); same as round 3 F12 → RAISED BEFORE (round 3, F12) | none |
| F6 | Claude N1 | The revert check of "A queue check during a tick" can pass by chance: the 0 ms follow-up can remove the item before the test reads it | VALID | `server.mjs` follow-up `setTimeout(…, 0)`; item removal in `startFromLine()` | Timing assertion added (see Final edits check for its corrected form) |
| F7 | Claude N2 | The wording says PR #5 is read one by one because it has no list row; `checkCondition()` reads `pulls/<n>` for every `PR #n merged` condition | VALID | `server.mjs` `checkCondition()` | Test text corrected |
| F8 | Claude N3 | No test proves `testTickChain`; the flag waits already order the requests | VALID | `runTestTick()` waits | Test text says the chain is a safe extra with no own revert check |
| F9 | Claude N4 | "logged once and ended" cannot be checked and is not needed | VALID | `runTestTick()` waits while `queueing` | Test waits only for the item and the first log line |
| F10 | Claude N5 | The parent-gone test should say `stdio: 'ignore'` | VALID | — | Test text |

Findings only one validator raised: Codex F1–F5; Claude F6–F10.

## Final edits check

Diff `-pre-round-4.md` → plan, read hunk by hunk with the three checks (citations, cross-references, propagation):

- Problem: the round 4 fix of F6 measured the tick answer from `t0` (the ▶ Launch of `two`) with a 900 ms threshold. Without `queueNext` the answer comes after the rest of the tick's own 1000 ms delay, which can be more than 900 ms after `t0`, so the revert check could still pass. Fix (Tests → "A queue check during a tick"): measure from `t2`, the moment the test sees the second `launch queue: test delay` line; with `queueNext` the answer comes about 2000 ms after it (own delay + follow-up delay), without it about 1000 ms; the threshold is 1800 ms. Checked again: the three log lines are the check of `one`, the tick's check and the follow-up; consistent with step 8 (the delay runs in every queue check, after `startFromLine()`).
- Propagation: "flag `queueNext`" → "counter `queueNext`" in Affected files and Wiring; the `busyCode` signature in step 1, step 2 and both tests; the parent plan in Affected files and step 16.
- Cross-references: steps 2, 5, 8, 11, 13 named in the plan still point at the right steps.
- Unresolved problems: none.

## Validation response

Applied 9 findings (VALID) and one fix of my own round 4 edit (Final edits check); F5 is RAISED BEFORE (round 3, F12). No owner decision was needed. This is round 4 of 4: the loop ends here.
