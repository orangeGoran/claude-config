**Validation round:** 3

## Plan validation: 20261221-130725-test-worker-snapshot-transport.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the owner decision 1A (no limit per run, no limit on the file count, keep 32 MB per file only for the batch format) and what its removal touches. Earlier settled items of round 1 and round 2 are not raised again.

The 1A change is applied in every section. `grep` for `SNAP_RUN_MAX`, `SNAP_FILES_MAX`, `SNAP_LIST_MAX`, `256 MB` and "runs locally" in the plan and the parent finds no hit. Goal, Context line 29, Decisions lines 37-38, Contracts line 77 (413 = "a file over 32 MB"), Wiring line 134 (exports `SNAP_FILE_MAX`, `SNAP_BATCH_MAX`, `SNAP_WANT_MAX`, `SNAP_MODES` only), steps 1, 3, 11 and 16, and the tests (lines 176, 177) all agree. The parent plan line 21 and line 25 say the same, and open decision 4 (line 40) is named as the only size limit. The per-file reason is correct against the design: `packBatch()` always sends the first file whole (step 3), so one batch is at most max(8 MB, file limit) raw; the worker reads it with `rawMax` = file limit + 1 MB and gunzips with `maxOutputLength` max(batch, file) + 1 MB (step 11). Both bounds hold for an incompressible 32 MB file plus the record headers (at most 4,096 x about 76 bytes).

### Blocking issues

None.

### Non-blocking concerns

- [Correctness of the reason] Decisions line 38 says "a file over the Node Buffer limit could not be sent at all". On the Node of this computer `buffer.constants.MAX_LENGTH` is 9007199254740991 (`node -p` gave v24.21.0, 2^53-1), so the Buffer limit is not the limit that binds. The real hard limits are the 2 GiB limit of one file read call and the string limit of 536,870,888 characters. The memory reason (three copies of one batch on two computers) is correct and enough. — plan line 38 — Change the sentence to "a file over 2 GB cannot be read in one call", or delete the half sentence.
- [Worker JSON path, no rawMax] Step 11 (plan line 162) reads the list with `request()` and no `rawMax`. That path (`apps/test-worker/worker.mjs:421-445`) collects all chunks with no limit, then calls `Buffer.concat(chunks).toString('utf8')` inside the `res.on('end')` listener (line 441), outside the `try` of line 443. A list text over 536,870,888 characters (about 3.5 million files at 150 bytes each) makes `toString()` throw inside an event listener. `apps/test-worker` has no `uncaughtException` handler (`grep` finds only one in a test), so the worker process stops; it does not refuse the job. This needs a huge repo, so it is not blocking, but with 1A there is no count limit to stop it. — `apps/test-worker/worker.mjs:441` — In step 11, read the list with `rawMax` set to the string limit (`buffer.constants.MAX_STRING_LENGTH`, a technical limit, not a run limit) and `JSON.parse` the raw bytes inside the `try` of `runSnapshot()`, so an oversized list gives `snapFailed`. Or say in Decisions that this case is accepted.
- [Performance of listOk() with no count limit] The format test (plan line 176) has `listOk()` take 150,000 entries, and the worker runs `listOk()` on each list. The rule "no path that is the parent folder of another entry" (step 1, line 152) is quadratic when it compares each pair (150,000^2 / 2 = about 1.1e10 compares); that test would time out. — plan lines 152, 176 — In step 1, say how the check works: put every folder prefix of every path (after NFC and lower case) into a Set, then a path that is in that Set is a parent of another entry (linear in the path length sum).
- [Hidden time limit] With no limit per run, `waitMs = 300000` (step 11, line 162) is now the only bound on the list build: a run that the dashboard cannot hash in 5 min gives `snapshot failed`. The build then still runs on the dashboard's one-at-a-time build chain (step 4, line 155) and delays the builds of other runs; `drop(id)` is called only on a gone job (step 6, line 157). At about 500 MB/s of SHA-256 this is about 150 GB, so it is not a real limit for the measured repos (80 MB, 39.3 MB). — plan lines 155, 157, 162 — Add one sentence to Decisions that `waitMs` is a time limit, not a size limit, and that a build with no caller for `idleMs` is not stopped (or let `makeSnaps()` skip the rest of a build whose ids were all dropped).
- [Error mapping on the worker disk] With no limit per run, the stage folder `<home>/jobs/<id>.snap/` (step 14, line 165) plus the snapshot folder can hold two copies of a large run. A write error in the download (ENOSPC) is not mapped in step 11; it falls to the `catch` of `runJob()` (`apps/test-worker/worker.mjs:936-938`), which gives `setup failed`, not `snapshot failed`. That is safe (the part runs here, the folder is dropped), only the text differs. — plan line 162, `apps/test-worker/worker.mjs:936` — In step 11, map a thrown write of a record to `'snapFailed'`, or accept `setup failed` and say so.

### Edge cases the plan should address

- A list text over the V8 string limit (millions of files) — the worker process stops in the JSON path today (see above).
- A run bigger than the free disk of the worker — the download fails with ENOSPC; the plan should name the refusal text.
- A list build that passes `waitMs` — the worker refuses, the dashboard build goes on and holds the build chain.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (1A scope: `request()` and `rawMax` at `apps/test-worker/worker.mjs:416-452` as described)
- [x] Reference implementation mirrored, deviations justified (unchanged since round 2)
- [x] Breaking changes for changed symbols listed (no new changed symbol in the 1A edit)
- [x] Wiring & registration matches the code (exports list has no removed constant)
- [x] Scope stays inside the goal; no open decision is taken silently (open decision 4 stays open; 1A is recorded in the plan and the parent)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no change since round 2)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (no test names a removed constant; "no total limit" cases at lines 176 and 177)
- [x] Docs: current state only respected (step 16 names "no limit per run" and the 32 MB limit with its reason)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`)
- [x] Release note step present (step 17)

```
Update the plan at .plans/20261221-130725-test-worker-snapshot-transport.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In Decisions ("One limit per file stays"), replace "a file over the Node Buffer limit could not be sent at all" with "a file over 2 GB cannot be read in one call", or delete that half sentence: Buffer.constants.MAX_LENGTH is 2^53-1 on Node 24 (evidence: plan line 38; node -p gave 9007199254740991).
2. In step 11, read the list with rawMax set to buffer.constants.MAX_STRING_LENGTH and JSON.parse the raw bytes in a try, so a list text over the string limit gives snapFailed and does not stop the worker process (evidence: apps/test-worker/worker.mjs:441, toString() outside the try of line 443; no uncaughtException handler in apps/test-worker).
3. In step 1, say that listOk() finds a parent-folder path with a Set of all folder prefixes (after NFC and lower case), so the 150,000-entry test stays linear (evidence: plan lines 152 and 176).
4. In Decisions, say that waitMs (300 s) is a time limit and not a size limit, and say what happens to a dashboard build whose ids were all dropped: skip the rest of it, or accept that it finishes (evidence: plan lines 155, 157, 162).
5. In step 11, map a thrown write of a record to the stage folder (for example ENOSPC) to 'snapFailed', or say that it gives 'setup failed' through the catch of runJob() (evidence: apps/test-worker/worker.mjs:936-938).

ADD THESE EDGE CASES:
- A list text over the V8 string limit (millions of files): snapFailed, no worker crash.
- A run bigger than the free disk of the worker: the refusal text.
- A list build that passes waitMs: the worker refusal and the state of the dashboard build chain.

Do not change anything the validation did not flag.
```
