**Validation round:** 1

## Plan validation: 20261222-123011-snapshot-root-check-late.md

**Verdict:** APPROVE WITH CHANGES

The line numbers of `routes.mjs`, `routes-snapshot.test.mjs` and `docs/plans-dashboard.md` below are those of `origin/main`.

### Blocking issues
- [Tests] The tests "with git held" cannot pass as written when the wrapper holds every git call — `apps/dashboard/features/test-workers/routes.mjs:510` awaits `projectOf()` before the root check, and `projectOf()` (`routes.mjs:404-410`) waits for `git remote get-url origin` through `originOf()` with no limit; `rootCheckMs` does not cover it — with all git held the offer never answers, so "gives 204", "answers in less than 1.5 s" and "the offers after the limit give 200 with no `snapshot`" hang, also the `ahead` test. The existing slow-git test exempts the origin call of the first project for this reason (`routes-snapshot.test.mjs:234`) — say in Unit tests and step 7 that the wrapper holds only the calls of the root check (`rev-parse`, `submodule status`), and lets `remote get-url` through.

### Non-blocking concerns
- [Discrepancy] "Each offer gets 204 after at most about 1 s" (Goal, item 3) and "The wait of one offer stays 1 s" hold only when the origins are known — `projectOf()` at `routes.mjs:510` has no limit, and step 2 shares its lookups but does not limit them; the plan itself measured up to 923 ms for cold origins — state that the 1 s covers the root check only. When cold lookups pass the 2 s of the wrapper (`check-slot-remote.mjs:25`), the wrapper gets `error` and sends the same id again after the gap (`check-slot.mjs:1699-1704`), so it recovers.
- [Logic] The log condition in step 6 can write a false line for a known id — `book.offer()` of a held id answers from the stored job (`book.mjs:531-534`) and can give `snapshot: true` while the new `why` is a timeout or `null` — write the line only when the answer has no `snapshot: true` and the id was not known before the call (keep the `book.job()` result from the check of the second bullet).
- [Goal] "The dashboard log says why an offer with a `root` stayed a patch" is not fully true — a good root whose reserved worker has only `patch` caps becomes a patch job with `why` `''` and no line (`book.mjs:425`) — add a reason for a `reserved` answer with no `snapshot`, for example `worker takes no snapshot`, or limit the claim in the Goal and in Harness constraints to the root check.
- [Logic] `git error` is kept 5 min, as a real refusal — a short git failure on a loaded computer then keeps every run of that folder on the patch path for 5 min, the same symptom that this plan fixes — keep `git error` for `ROOT_LATE_KEEP_MS` too, or say why not. The same call failure in `treeOf()` gives `not a work tree` (`routes.mjs:433-438`), so give a failed `rev-parse` the reason `git error`, except a clean "not a repository" answer if the plan wants to tell them apart.
- [Tests] The timer of `rootLimitMs` (60000 in `build()`) keeps the test process alive after a test that leaves git held — `close()` (`routes.mjs:582-588`) does not know the running checks — release git in the `finally` of each such test, or `unref()` the timer.
- [Tests] The test "a cancelled job drops its file list" builds its own routes with `rootCheckMs: 60000` (`routes-snapshot.test.mjs:205`) and not through `build()` — it would get the 10 s default of `rootLimitMs`, against the rule "A short time limit around real git work is an option for the tests" (`apps/dashboard/AGENTS.md:26`) — pass `rootLimitMs: 60000` there too.
- [Docs] The guide lists every job line of the dashboard in "The job lines." (`docs/plans-dashboard.md:269`), and the doc comment of `jobLine()` says "one job event of the book" (`routes.mjs:114-119`) — step 8 and step 5 change neither — add `stays a patch (<reason>)` to both.
- [Measurement] The Context gives timings from "an inline `node -e` script" without the command — nobody can repeat them — add the command or mark them as the author's one-time measurement. Not verified in this review.

### Edge cases the plan should address
- The late check of an `ahead` offer: the good result is kept 5 min, so under load the first ahead offer after each expiry still goes as a patch — the plan decides this openly; name it in the guide text so the owner does not read it as the old defect.
- An offer whose wrapper stopped waiting (over 2 s) and sends the same id again while the first handler still runs — both must end in one job; the `book.job()` check plus `book.offer()` in the same tick covers it only when no `await` comes between them. State that.
- A local ticket that starts during the 5 s gap: the part runs here and not on the worker — normal behavior, but the owner's check after the merge must not read it as a failure.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `features/index.mjs` and the three route test files; the new option is optional)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint or status; the held-git tests need the fix above)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (the job lines list at `docs/plans-dashboard.md:269` would be out of date)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`.claude/settings.json:38` and `:53`; no deny rule matches)
- [x] Release note step present

```
Update the plan at .plans/20261222-123011-snapshot-root-check-late.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Unit tests and step 7, say that the git wrapper holds only the calls of the root check (rev-parse, submodule status) and lets `remote get-url` through: projectOf() waits for it with no limit before the root check, so an offer with all git held never answers. (evidence: apps/dashboard/features/test-workers/routes.mjs:404-410 and :510 on origin/main; routes-snapshot.test.mjs:234)

SHOULD FIX:
1. Say that the 1 s limit covers the root check only, not the origin lookups of projectOf(). (evidence: routes.mjs:510)
2. In step 6, write the patch log line only for an id that was not known before the call and an answer with no `snapshot: true`. (evidence: apps/dashboard/features/test-workers/book.mjs:531-534)
3. Log a reason when a good root becomes a patch job because the worker has no snapshot caps, or limit the claim in the Goal and Harness constraints. (evidence: book.mjs:425)
4. Keep `git error` only for ROOT_LATE_KEEP_MS, and give a failed rev-parse the reason `git error`. (evidence: routes.mjs:433-438)
5. Release git in the finally of each held-git test, or unref the rootLimitMs timer, so it does not keep the test process alive. (evidence: routes.mjs:582-588)
6. Pass rootLimitMs: 60000 in the "a cancelled job drops its file list" test too. (evidence: routes-snapshot.test.mjs:205)
7. Add `stays a patch (<reason>)` to "The job lines." of the guide and to the doc comment of jobLine(). (evidence: docs/plans-dashboard.md:269; routes.mjs:114-119)
8. Add the measurement command, or mark the timings as a one-time measurement.

ADD THESE EDGE CASES:
- Under load, the first ahead offer after the 5 min keep time still goes as a patch (decided; name it in the guide).
- The same id offered again while the first handler still runs: no await between book.job() and book.offer().
- A local ticket that starts in the 5 s gap runs the part here.

Do not change anything the validation did not flag.
```
