**Validation round:** 4

## Plan validation: 20261221-130725-test-worker-snapshot-transport.md

**Verdict:** APPROVE WITH CHANGES

Scope of this round: the owner change of `SNAP_FILE_MAX` from 32 MB to 128 MB (2026-12-22) and everything that depends on it. Rounds 1-3 validated the rest.

### Blocking issues

None.

The change is consistent through the plan. `grep "32 MB"` finds only the "was 32 MB" history in the owner bullet (plan line 40) and in the parent plan line 21. Both are fine for a plan. The 413 contract line (81), step 1 (156), step 11 (166), the 413 worker case (190) and docs step 16 (171) all say 128 MB. The parent plan names 128 MB (lines 21, 25).

Checked against the code:
- `request()` of `apps/test-worker/worker.mjs:421-452` takes `timeoutMs` as its 4th argument (default 30000) and passes it as the `timeout` option of `http.request` (line 427). Node uses it as a socket idle timeout (`req.on('timeout')`, line 448), not a total time. A 120 s value covers the silent time while the dashboard reads and gzips one 128 MB record. After that, data flows and resets the timer, so a slow 129 MB transfer does not time out. The plan's reason (line 41, step 11: "before the first answer byte") matches these semantics.
- `rawMax` (line 432) applies to 200 answers only. Other answers get `Math.max(rawMax, RAW_OTHER_MAX)` (64 KB, line 76), so the 409/410/404 JSON bodies still fit. A 129 MB `rawMax` is fine.
- `worker-port.mjs`: `BODY_MAX` (12 MB, line 8) limits only the request body. A `want` of 4,096 hashes is about 275 KB, so it fits. `server.requestTimeout = 0` (line 140) and `headersTimeout` (line 139) do not limit the time to send an answer, so a long gzip and a 129 MB answer are not cut by the dashboard.
- Node limits: 129 MB is far below `buffer.constants.MAX_LENGTH` (at least 2 GB on 64-bit Node 18+) and below the `zlib` `maxOutputLength` maximum.
- Test fixtures: every test that names the file limit uses small `limits` (lines 181, 186) or a stubbed 413 answer (line 190, "the test never writes a large file"). The `entryOk()` case "a size of the file limit + 1" (line 180) checks a number only and writes no file. No test writes a large file.
- `book.mjs:45` `STATUS_PHASES` has no time limit per phase, and the worker has no fetch phase timeout. A long `fetch` phase for a 128 MB download is not cut by the book.

### Non-blocking concerns

- [Edge cases / memory] The memory note (line 42) undercounts the copies at 128 MB. On the dashboard, `packRecords()` (step 1) builds "one Buffer of the records", which is a second copy of the file next to the `readEntry()` buffer, plus the gzip output. That is about 3 x 128 MB for each worker that downloads at the same time, not "128 MB plus the gzip buffer". On the worker, `request()` keeps the chunks and then calls `Buffer.concat(chunks)` (worker.mjs:440), so for a short time it holds 2 x 129 MB of gzip bytes plus the 129 MB gunzip output. At 32 MB this did not matter. At 128 MB, with 2-3 workers downloading at the same time, the dashboard can hold about 1 GB. Suggestion: in step 3, let `packBatch()` pass the header and file Buffers as a list to one `Buffer.concat`, or drop the file reference before the gzip. Or correct the figure in the Decisions bullet and in docs step 16 ("up to about three to four copies").
- [Edge cases / event loop] Steps 2-3 hash each file with `node:crypto` after a whole-file read. A synchronous `hash.update()` of a 128 MB buffer blocks the dashboard event loop for about 0.3-0.5 s (32 MB: about 0.1 s), and this happens during the list build and again in `packBatch()`. That is not verified by measurement. Suggestion: update the hash in chunks of about 1 MB with a `setImmediate` between them, or accept the delay and write it under Decisions.
- [Consistency] Step 11 sets `rawMax` = file limit + 1 MB, but `maxOutputLength` = max(batch limit, file limit) + 1 MB. The gzip bytes of one batch can be close to the raw batch size (incompressible data), and the raw batch is bounded by max(batch, file limit) plus the record headers. The defaults are safe (128 MB > 8 MB). But a `limits` test hook with a batch limit above the file limit would make a correct answer fail as `snapFailed`. Suggestion: use max(batch limit, file limit) + 1 MB for `rawMax` too.

### Edge cases the plan should address

- Two or three workers download a 128 MB file at the same time. The memory on the dashboard is the sum (see the first concern). Write the figure down, or limit the parallel large batches.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (for the 128 MB change: `request()` worker.mjs:421, `RAW_OTHER_MAX` worker.mjs:76, `BODY_MAX` worker-port.mjs:8, `STATUS_PHASES` book.mjs:45)
- [x] Reference implementation mirrored, deviations justified (unchanged since round 3)
- [x] Breaking changes for changed symbols listed (unchanged since round 3)
- [x] Wiring & registration matches the code (unchanged since round 3)
- [x] Scope stays inside the goal; no open decision is taken silently (the 128 MB limit is an owner decision, recorded at line 40)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (the tests keep small limits; no large fixture)
- [x] Docs: current state only respected (step 16 names 128 MB and the reason)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (unchanged since round 3)
- [x] Release note step present (step 17)

```
Update the plan at .plans/20261221-130725-test-worker-snapshot-transport.md. A validation found the issues below. There is no blocking item. Keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Correct the memory figure for a 128 MB file in the Decisions bullet "One limit per file stays" (and in the reason of docs step 16). On the dashboard, packRecords() makes a second copy next to the read buffer, plus the gzip output: about 3 x 128 MB for each worker that downloads at the same time. On the worker, request() keeps the chunks and calls Buffer.concat, then gunzips: about 3 x 129 MB for a short time. Alternative: in step 3, let packBatch() avoid the extra copy (one Buffer.concat of the header and file buffers, then drop them before the gzip). (evidence: plan line 42, step 1 line 156; apps/test-worker/worker.mjs:433-440)
2. In step 2 or step 3, hash a large file in chunks (for example 1 MB with a setImmediate between them), or write under Decisions that one 128 MB file blocks the dashboard event loop for less than a second during the build and the batch. (evidence: plan lines 157-158)
3. In step 11, set the rawMax of POST /worker/files to max(batch limit, file limit) + 1 MB, the same rule as maxOutputLength. A limits test hook with a batch limit above the file limit would otherwise refuse a correct answer. (evidence: plan line 166)

ADD THESE EDGE CASES:
- Two or three workers download a 128 MB file at the same time: give the dashboard memory figure, or limit the parallel large batches.

Do not change anything the validation did not flag.
```
