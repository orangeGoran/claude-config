# Validation round 1: 20261220-102601-main-stays-green

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking), Claude (should fix 4) | Step 5 used an undefined `project` variable, and the engine test has 2 resumes, not 3 | VALID: watcher-tickets.test.mjs posts `{ project: 'eng-web', slug }` twice and `{ project: 'ct-web', slug }` once | Step 5 names each project value; the counts are 2 and 1 |
| F2 | Codex (blocking), Claude (blocking) | "a done that the coordinator never accepts": holding the first answer is circular; sendDone() awaits the answer, and its window starts before the first request | VALID: sendDone() in apps/test-worker/worker.mjs returns when `Date.now() + doneRetryMs > until` | Answer at once, widen the window to doneMaxMs 3000 with doneRetryMs 50 |
| F3 | Codex (blocking), Claude (should fix 3) | check-slot cleanup does not stop the fake suite (it waits for FAKE_WAIT_FILE forever) on the early-failure path | VALID: the fake writes `fake-<shard>.pid` in r.pids; killPidFile() and stopAll() do not touch it | New stopTree(): kill every pid of r.pids, the grandchild and the wrapper, tolerate missing files, wait for the exit (bound 5 s) |
| F4 | Codex (blocking), Claude (should fix 1) | worker until() gives false on timeout; the gates and held answers have no bound | VALID: until() of worker.test.mjs returns ok() and does not throw | Each wait is `assert.ok(await until(...))`; a finally releases the gates; FAKE_GATE_MAX_MS bounds the suite waits (30 s); the held done answer is bounded at 10 s |
| F5 | Codex (should fix), Claude (should fix 7) | The load-evidence text is wrong: test-cost.mjs has an allow rule, and the run uses scoped gates | VALID: `.claude/settings.json` allows `Bash(node scripts/test-cost.mjs*)` | Tests text rewritten: scoped gates before the merge, the full-suite batch and later runs after it |
| F6 | Codex (should fix) | No direct assert that the rendered hook lets the review-patch row pass | VALID | Step 1 adds the assert to the "end to end: the rendered hook …" test; `test/test-line-guard.test.mjs` added to Affected files |
| F7 | Codex (should fix), Claude (nit) | The live hook stays unfixed until the hand copy; no check for the copies | VALID | Steps 2 and 7 say it and give a diff or cmp check |
| F8 | Claude (should fix 2) | readTicket() throws ENOENT, and the until() of the self-test does not catch errors | VALID: until() of check-slot.selftest.mjs has no try | Step 6(c) wraps the read in try/catch |
| F9 | Claude (should fix 5) | Sibling with the same resume race: the sprint engines test of watcher-sprints.test.mjs | VALID: it posts /api/resume right after the launch lines and ignores the answer | resumeWhenFree() moves to watcher-helpers.mjs (exported); the sibling uses it; 2 files added to Affected files; a How to verify row added |
| F10 | Claude (should fix 6) | The new bootstrap-collect-run test cannot read the clone source from the origin remote | VALID: setup() sets the bare origin later | The test reads the oldest HEAD reflog entry (`clone: from <source>`) |
| F11 | Claude (should fix 8) | Hard rules: say why no restart is needed | VALID | Restart line names the test helper and says the service never loads it |
| F12 | Claude (nit) | readProgress() is in job-status.mjs, not worker.mjs | VALID | Step 8 fixed |
| F13 | Claude (nit) | Moving until() in worker.test.mjs is not needed | VALID: no top-level await | Step 9 keeps it in place |
| F14 | Claude (nit) | The 38 MB number has no command | VALID | `git count-objects -vH` size-pack 37.34 MiB named |
| F15 | Claude (nit) | `all` must be declared before coordinator() in the 410 test | VALID | Step 9 says it |
| F16 | Codex (non-blocking) | The flaky root causes are not reproduced | PARTIALLY VALID: already said in Context; the races cannot be forced; no change |
| F17 | Codex (edge case) | A resume that gets a permanent error must fail at once | VALID | resumeWhenFree() fails at once on an answer that is not the busy answer; a unit test line added |

Only Codex raised F6, F16 and F17. Only Claude raised F8 to F15.

## Validation response

Accepted and applied: F1 to F15, F17. F16 needs no change (Context already says that only #413 was reproduced). No owner decision was needed: every fix is inside the plan's chosen approach.
