**Validation round:** 2

## Plan validation: 20261216-232518-worker-job-status-shipyard.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are all in the plan and match the code. I found no blocking issue. Five small gaps remain: how the drawer shows a field that the book set to null, a `..` path in the status, the phase list typed by hand, the expected file name in the job-beat test, and the Browser test text.

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / wrong text] Step 8 says how statusLine() shows `cpu: null` (`cpu - · mem -`) and `pass: null` (no tests part). It does not say what happens when the book's check (Step 4) sets only one field to null: `elapsedMs` or `silentMs` null → `null + ageMs` shows only the age as the job time; `rssKb` null with a number `cpu` → wvBytes(null) gives `0 MB`; `procs` null → `null procs`; `fileCount` null → no `(+N)` even with 5 files. Plan line 40 lets each of these fields become null on its own. Evidence: plan lines 40, 106, 110; `bytesText()` at `apps/test-worker/job-status.mjs:190-193`. Suggestion: in Step 8, draw the cpu/mem/procs part only when all three are numbers (else `cpu - · mem -`). Draw a null time as `-`. Compute `(+N)` from `max(fileCount ?? 0, files.length) - 2`. Add one workers-view test with a status in which the book nulled these fields.
- [Public repo / privacy] Step 1 replaces only an *absolute* path with its basename. treeOf() also keeps a relative path that starts with `..` (`apps/test-worker/job-status.mjs:172-173`: `shown = … !rel.startsWith('..') && !path.isAbsolute(rel) ? rel : tests[0]`; `tests[0]` can be a relative argument such as `../other/x.test.mjs`). Such a path still names a folder outside the job folder and leaves the worker computer. Suggestion: in statusOf(), keep only a relative path with no `..` part; give every other path as `path.basename()`. Add a test case for a `../` path.
- [Contracts / follow existing patterns] Step 4 writes the 8 phases by hand in `book.mjs` (`PHASES`). The worker has no exported phase list: the phases appear as string literals in `mark()` calls (`apps/test-worker/worker.mjs:747, 761, 780, 815, 834`) and in `OUTPUT_PHASES` (`worker.mjs:67`). A new phase in the worker would then make the book drop every status of that phase with no error. Suggestion: export `PHASES` from `apps/test-worker/job-status.mjs` and import it in `book.mjs`. Server code may import `apps/test-worker/` (`worker.mjs:35` already imports `../dashboard/core/install-step.mjs` the other way). Or add a test that compares the two lists.
- [Test precision] The job-beat test (plan line 123) uses the ps hook of the test "a ps hook gives …". That hook gives the file `/x/apps/a/test/x.test.mjs` (`apps/test-worker/test/worker.test.mjs:937`), which is outside the job folder. Under Step 1 the beat's `files` must therefore be `['x.test.mjs']`, not the full path. The terminal line keeps the full path (`worker.test.mjs:941`). Suggestion: state the exact expected value `files: ['x.test.mjs']` and `fileCount: 1`, so the implementer does not "fix" statusOf() to match the terminal.
- [Browser test text] "What to compare" (plan line 152) expects "the exact text of the Goal example". The Browser test job is `demo-web`, `full`, part 1 of 1 (plan line 150), so the line starts `demo-web full 1/1 · test …`, not `claude-config full 1/3 · …`. Suggestion: write the expected text for the Browser test data.
- [Browser test data] "With the picker on another project, the line is gone" (line 152) needs a second registered project. Step 1 of the Browser test (line 148) registers only `demo-web`. Suggestion: add a second made-up project (for example `demo-api`, with no workers) to `pipeline-projects.json`.
- [Roadmap] `docs/roadmap.md:47` still says "Two plans; plan 1 … is written; plan 2 (the status in Shipyard) is not written yet". The parent plan now has 4 plans, and plan 1 is merged. This plan does not have to fix that. The conductor or the parent update should refresh the line.
- [Docs] Steps 4 and 5 say "update the doc comments of beat() and liveJobs()". These texts are in the one large JSDoc block of makeBook() (`apps/dashboard/features/test-workers/book.mjs:137` and `:165`), not on the methods. Suggestion: name those two lines.

### Edge cases the plan should address

- The book's check sets one number field to null while the other fields are good: the drawer line must not show `null procs`, `0 MB` or a time that is only the age (see the first concern above).
- A test file path with `..`: it must not leave the worker (see the second concern above).
- A laptop sleep: expire() moves `j.beat` and `j.handedAt` by the gap (`book.mjs:345`) but not `j.status.at`. After a wake, the status is hidden until the next beat. This is acceptable. One sentence in the Decisions would make it intended, not accidental.

### What I checked

- The quoted code matches the files: the guard `if (st.ended || st.phase !== phase || j.child !== child) return;` (`worker.mjs:696`), `beat(); const timer = setInterval(beat, beatMs);` (`worker.mjs:650-651`), `clearInterval(timer)` in the finally block (`worker.mjs:846`), and `jobs.set(job.id, j)` (`worker.mjs:609`).
- The move in Step 3 is safe. Nothing between `worker.mjs:651` and `:739` awaits or returns, so `timer` is still declared before the `try`. Without the move, the first status() call hits the TDZ, the catch makes `s` null, and the job-beat test fails as the plan says.
- The beat call is `book.beat(name, b.id)` at `worker-port.mjs:131`. The receipt path and the run path are at `book.mjs:491-499`. liveJobs() is at `book.mjs:578-584`. The beat consumers are only worker-port.mjs and the book tests. The only exact liveJobs() expectation is `book.test.mjs:573`, which Step 10 updates. `routes-test-workers.test.mjs:565` compares only `[]`. The drawer tests use jobs with no status (`dashboard-test-line.test.mjs:369`) and still pass.
- `/api/workers` consumers: drawer.js, workers-card.js and settings/panel.js (`panel.js:218`). None of them reads every key of a job, so the new key breaks nothing.
- `workers-view.js`: the table has 7 columns (`:104`), so `colspan="7"` fits. drawer.js has no `statusLine`, `wvBytes` or `wvSecs` name (grep finds no match). The CSS rules `.tl-table tr.tl-off td` and `td.tl-flaky { color:var(--warn) }` exist (`test-line.css:14, 24`). The drawer redraws every 5 s with fresh data (`drawer.js:193, 197`), so adding `ageMs` works.
- The Goal example text agrees with statusText() (`job-status.mjs:203-214`) and bytesText(1887436) = `1.8 GB`.
- The docs anchors "**The status lines.**" (`docs/plans-dashboard.md:245`) and the `GET /api/workers` field list (`:260`) exist.
- The new test files fall under the npm test globs (`package.json:10`). The job tests set `platform: 'darwin'` (`worker-helpers.mjs:120`), so they need no Mac-only mark.
- `node .claude/scripts/lane-check.mjs plan <plan>` prints `full (R1 size: 14 files, limit 4)`, the same as the plan's Lane line.
- Allow rules: `check-slot.mjs` (`.claude/settings.json:38`), `changelog-validate.mjs` (`:49`), and for the Browser test `DASH_PORT=* node apps/dashboard/server.mjs*` and `curl -s -o /dev/null -w *` (`auto-pipeline.sh:82`), `git remote get-url*` and `git rev-parse*` (`settings.json:18, 20`). No deny rule matches. No test runner runs outside the test line.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; settings/panel.js also reads /api/workers but needs no change)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the 401, 404 and 410 cases of the beat exist in worker-port.test.mjs; the foreign worker case is in book-status)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (a `..` relative path can still leave the worker; non-blocking)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [ ] Contracts respected (the phase list is typed by hand in book.mjs; non-blocking)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261216-232518-worker-job-status-shipyard.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
(none)

SHOULD FIX:
1. In Step 8, say how statusLine() draws a field that the book set to null: draw the cpu/mem/procs part only when cpu, rssKb and procs are all numbers (else `cpu - · mem -`); draw a null elapsedMs or silentMs as `-` (do not add ageMs to null); compute `(+N)` from `max(fileCount ?? 0, files.length) - 2`. Add a workers-view test for such a status. (evidence: plan lines 40, 110; apps/test-worker/job-status.mjs:190-193)
2. In Step 1, keep a file path only when it is relative with no `..` part; give every other path (absolute or starting with `..`) as path.basename(). Add a `../` case to the statusOf() tests. (evidence: apps/test-worker/job-status.mjs:172-173)
3. Export PHASES (the 8 phases) from apps/test-worker/job-status.mjs and import it in book.mjs, or add a test that the book's list equals the worker's list. (evidence: apps/test-worker/worker.mjs:67, 747, 761, 780, 815, 834)
4. In the job-beat test, state the expected values `files: ['x.test.mjs']` and `fileCount: 1`: the ps hook's path /x/apps/a/test/x.test.mjs is outside the job folder. (evidence: apps/test-worker/test/worker.test.mjs:937, 941)
5. In the Browser test "What to compare", write the expected line for the test data (`demo-web full 1/1 · test …`), not "the exact text of the Goal example". Add a second made-up project to pipeline-projects.json, so the picker can hide demo-web. (evidence: plan lines 148, 150, 152)
6. In Steps 4 and 5, name the makeBook() JSDoc lines to update for beat() and liveJobs(). (evidence: apps/dashboard/features/test-workers/book.mjs:137, 165)

ADD THESE EDGE CASES:
- A status in which the book nulled one number field: the drawer shows no `null procs`, no `0 MB` and no time that is only the age.
- A test file path with `..`: only its file name leaves the worker.
- A laptop sleep: expire() moves j.beat by the gap but not j.status.at, so the line is hidden until the next beat (state that this is intended).

Do not change anything the validation did not flag.
```
