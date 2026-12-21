# Validation round 4 — 20261221-130725-test-worker-snapshot-transport

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES, 0 blocking)
- Codex: ON (`-validation-codex-4.md`, 1 blocking)
- Run: `--max-rounds 1`, after the owner change of `SNAP_FILE_MAX` from 32 MB to 128 MB (2026-12-22), applied before the snapshot `-pre-round-4.md`.

## Findings

| # | Raised by | Finding | Verdict | Fix |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | The root check cache is keyed by root only, so a root that passed for project A's origin passes for project B's origin while warm. | VALID (`routes.mjs:335-352` keys `origins` by root; the plan cached "per root") | Cache key is root + normalized offer origin (Decisions, step 7); test with two projects of different origins (Tests, routes-snapshot). |
| F2 | Claude N1, Codex S1 | The 128 MB memory figure is too low: `packRecords()` copies the file, the worker concatenates the answer chunks; parallel downloads add up. | VALID | Decisions: about 3 × 128 MB per downloading worker on the dashboard, about 3 × 129 MB on the worker, peak accepted with reason. |
| F3 | Claude N3, Codex S2 | `rawMax` = file limit + 1 MB refuses a good answer when a test sets the batch limit above the file limit. | VALID | Step 11: `rawMax` max(batch limit, file limit) + 1 MB, the gunzip rule. |
| F4 | Codex S3 | No test checks the 128 MB constant and the 120 s timeout. | VALID | Tests: constant checks in snapshot-format.test; a recording fake `request` in worker snapshot.test. No large file. |
| F5 | Claude N2 | One SHA-256 call on 128 MB stops the dashboard for tenths of a second. | VALID (estimate, not measured) | Step 3: hash in 8 MB slices with a `setImmediate` yield; Decisions bullet. |
| F6 | Claude edge, Codex edge | Several workers download near-limit files at once. | PARTIALLY VALID | Memory figure for 3 workers in Decisions; no cap (not in scope). |

Only Codex found F1 and F4. Only Claude found F5.

## Regressions

None (first round of this run; `k` = 1).

## Final edits check

`diff -u -pre-round-4.md <plan>` read hunk by hunk: each hunk does what its finding asked. Propagation: "per root" no longer appears; `rawMax` rule is the same in step 11 and Tests; the 128 MB value is the same in Decisions, contract 413, step 1, step 11 and docs step 16; "32 MB" stays only as "was 32 MB" in the owner bullet. One fix made in this check: the memory bullet first said "The owner accepts this peak", which the owner did not say; changed to a safe engineering choice of the plan (Decisions). Unresolved: none.

## Validation response

Accepted: F1, F2, F3, F4, F5; F6 partially (figure, no cap). Rejected: none. Status: READY (round 1 edits self-checked).
