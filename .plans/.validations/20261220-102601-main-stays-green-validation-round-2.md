# Validation round 2: 20261220-102601-main-stays-green

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK)
- Regressions from round 1 edits (step a, diff pre-round-1 → pre-round-2): none. Citations, step numbers and the propagation of F1 to F17 were checked again; the Affected files, Breaking changes and How to verify sections carry the new helper and the sibling file.

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking), Claude (should fix 1) | The FAKE_GATE_DIR gate does not end on `end` alone; the real-ps test and the failure cleanup write only `end` | VALID | Step 8(a): the first wait ends on `quiet` or `end` |
| F2 | Codex (blocking) | stopTree() takes one snapshot of pid files; a child that starts during teardown can survive | VALID: check-slot.mjs spawns detached groups; the fake writes its pid file after its start | Step 6(b): write the wait file first (every fake exits by itself), kill and await the wrapper (no new part), then poll the pid files until none runs and the count of fake pid files matches the started parts in the wrapper output |
| F3 | Codex (blocking, part) | Add a test that triggers cleanup before the pid files appear | PARTIALLY VALID: the race needs fault injection in the self-test itself; the order of F2 covers it by construction, and a missing pid file is not an error | No extra test |
| F4 | Codex (should fix), Claude (should fix 4) | resumeWhenFree() retries every `{ ok: false, output }` answer, also 'the run is live' and the PR-update answer | VALID: RESUME_BUSY in launchRoutes() has resume and live texts; PR_UPDATE_BUSY in server.mjs has the same shape | Step 5 retries only on 'a resume of this plan runs now' and fails at once on any other answer; it names `until(fn, what, ms)` |
| F5 | Codex (should fix) | doneMaxMs 3000 makes the window wider but does not remove it | VALID | Step 9 and Tests say so, with the reason (sendDone() awaits the answer before it retries) |
| F6 | Codex (should fix) | worker-helpers.mjs is also used by warm-folders.test.mjs | VALID: also job-beat.test.mjs (grep) | Both files added to How to verify |
| F7 | Claude (should fix 2) | "signal: SIGTERM stops the suite and its grandchild …" leaks the wrapper and the fake on an early failure | VALID: its finally kills only the grandchild | Step 6(b) uses stopTree() there too |
| F8 | Claude (should fix 3) | Same resume race in `apps/dashboard/test/dashboard-launch.test.mjs` | VALID, never seen failing; the file may not import watcher-helpers.mjs | Follow-up ticket #421; named in Context |
| F9 | Claude (should fix 5) | stopTree(): SIGKILL only a running pid (pid reuse); r.pids is a folder; until() of the file throws a fixed text | VALID | Step 6(b) fixed |
| F10 | Claude (should fix 6) | The restart rule names every change under features/: list it under Open items | VALID | Hard rules line says the run lists it with the reason |
| F11 | Claude (should fix 7) | "a running job": remove FAKE_SLEEP; give the gate line a fixed text | VALID | Steps 8(a) and 9 fixed (`gate: running`) |
| F12 | Claude (should fix 8) | The Lane line says 12 files, Affected files lists 13 | INVALID: `node .claude/scripts/lane-check.mjs plan` prints `full (R1 size: 12 files, limit 4)`; the lane line is the tool output and is never written by hand |
| F13 | Codex (non-blocking) | The historical failures are not reproduced | RAISED BEFORE (round 1, F16) |

Only Codex raised F2, F3, F5 and F6. Only Claude raised F7 to F12.

## Validation response

Accepted and applied: F1, F2, F4 to F11. F3 partly (no extra test). F12 rejected with the lane-check output. F13 raised before. No owner decision was needed.

## Final edits check

Diff of `-pre-round-2.md` against the plan, read hunk by hunk:

- Problem found: stopTree() counted only the "part <i>/<n> started" lines, but a one-part run (the SIGTERM test) prints "<suite>: 1 ticket, …" instead (check-slot.mjs, the say() before runPart()), so the count was 0 there. Fixed in Steps, Step 6(b): the count is the started lines, or 1 when the one-ticket line is there. Checked again: the one-ticket and the part lines are both said before runPart() spawns the part.
- Citations: the symbols named in the new hunks were opened again (RESUME_BUSY in launchRoutes(), PR_UPDATE_BUSY in server.mjs, the say() lines of check-slot.mjs, the SIGTERM test of check-slot.selftest.mjs, the importers of worker-helpers.mjs).
- Cross-references: "Step 9 says why" points to Step 9 (the done tests); Step 5 and Step 6 numbers are unchanged.
- Propagation: the gate change (F1) is in Step 8(a) and the Step 9 finally; the resume rule (F4) is in Step 5 and the Unit tests line; the window claim (F5) is in Step 9 and Tests.
- Unresolved problems: none.

Lane check after the last edit: `full (R1 size: 12 files, limit 4)`, unchanged.
