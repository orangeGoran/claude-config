# Validation round 2 — 20261216-232518-worker-job-status-shipyard

- Claude: ON (APPROVE WITH CHANGES, 0 blocking) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK, 4 blocking) — `-validation-codex-2.md`
- Regressions from round 1 edits: 0 (Claude checked the moved first beat, the liveJobs() test change, the colspan and the Goal text against the code)
- Raised before: 0

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | A new job has no `status` key: `j.status.seq` on undefined | VALID | Step 4 compares with `j.statusSeq ?? -1`; a test for the first status (the receipt). |
| F2 | Codex (blocking) | `silentMs` can be fractional (file mtime), and the book takes only whole numbers | VALID | statusOf() rounds both times; a test with 1234.56. |
| F3 | Codex (blocking) + Claude | A `../` relative path outside the job folder leaves the worker | VALID | statusOf() gives the file name for a path that is absolute or starts with `..`; tests. |
| F4 | Codex (blocking) | A clear resets the order, so a late older beat can come back | VALID | `j.statusSeq` kept apart from the shown status; a clear never lowers it; a test. |
| F5 | Codex + Claude | How null fields draw in the drawer | VALID | Step 8 lists each null field; a test checks no `null` or `NaN`. |
| F6 | Claude | The phase list is typed by hand in book.mjs | VALID | PHASES exported from job-status.mjs; tests check worker.mjs names and STATUS_PHASES against it. |
| F7 | Claude | The job-beat test must expect `files: ['x.test.mjs']` (the hook file is outside the folder) | VALID | Exact values in the test text; a second hook with a file inside the folder. |
| F8 | Claude | The Browser test text names the wrong job, and one project cannot be hidden | VALID | The expected text is `demo-web full 1/1 …`; a second project `demo-api`. |
| F9 | Claude | The doc comments of beat() and liveJobs() are in the makeBook() block | VALID | Step 4 points to that block. |
| F10 | Claude | `docs/roadmap.md` says plan 2 is not written yet | OUTSIDE THIS PLAN | A lead chat writes only plan files; the conductor or the owner updates the roadmap line. Named in the report. |

Only Codex: F1, F2, F4. Only Claude: F6–F10.

## Validation response

All valid findings applied. No owner decision needed.

## Final edits check

Diff `-pre-round-2.md` → plan, hunk by hunk:

- Decisions (seq), Step 1 (paths, rounding, PHASES), Step 4 (statusSeq, STATUS_PHASES, doc block), Step 8 (null fields), Tests (each new case) and the Browser test (demo-api, the exact text) agree with each other.
- Problem found: the PHASES test named only `mark('<name>')` calls, but the setup steps come through `onStep('submodules')` and `onStep('install')` (worker.mjs). Fixed in Step 1 and in the job-status test: both call forms.
- The Goal flow item 2 ("unless it already keeps a status with a higher seq") still holds with statusSeq.
- Step numbers unchanged (1–14); "Step 6", "Step 8", "Step 10" references still point at the right steps.

Fixes made in this check: Step 1 and Tests (onStep names). Unresolved problems: none.
