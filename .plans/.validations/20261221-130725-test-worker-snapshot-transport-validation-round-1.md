# Validation round 1: 20261221-130725-test-worker-snapshot-transport.md

- Claude (plan-validator): ON — NEEDS REWORK (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round of this run)

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude B1, Codex B1 | The list cache keyed by root alone lets a later wrapper run reuse an old list; a warm worker then never asks for the changed file. | VALID (job id is `${process.pid}-${ticket}-${try}`, template check-slot.mjs `idOf`) | Share a list only for the same root and wrapper pid (step 4); Goal states the snapshot-at-build semantics; test for another pid. |
| F2 | Claude B2, Codex B3 | Local copies are read from the folder while the build deletes and overwrites it (rename, swap). | VALID | Need phase copies every local source to `<stage>/<sha256>` before any delete; the build writes only from the stage (step 11); rename and swap tests. |
| F3 | Claude B3 | A failed build leaves a half-built folder that the keep rule (`stepStarted` only from submodules or install, worker.mjs) keeps; file-to-folder changes fail again. | VALID | `onBuild()` sets `stepStarted`; the manifest file is deleted before the build; type-changing paths and empty parents removed (steps 11, 13); tests. |
| F4 | Codex B2 | A symlink's target text cannot be read by a normal file read in the batch. | VALID | `readEntry()` reads symlinks with `readlink` and checks the type again (step 2); symlink tests in list, batch and end to end. |
| F5 | Codex B4, Claude other | `x-snapshot-files` cannot be read: worker `request()` gives `{ status, raw }` only (worker.mjs `request`). | VALID | Header dropped; the worker reads the records and asks again for the rest (Contracts, Decisions, step 11). |
| F6 | Codex B5 | `projectOf()` returning an entry breaks `spec.project` (routes.mjs offer row, workers-view.js). | VALID | New `projectEntryOf()`; `projectOf()` unchanged (step 7, Breaking changes); test of the project name. |
| F7 | Codex B6 | The install key of a snapshot folder has no submodule state. | VALID | The list carries `subs` (`git submodule status --recursive` of the run folder); `installIn()` uses it (steps 3, 13); test. |
| F8 | Codex B7 | A file is read whole before the size check. | VALID | `lstat` size check before the read, bounded read of size + 1 bytes (step 2); test. |
| F9 | Codex B8, Claude edge | Reads are not confined: a parent folder can become a symlink to outside the root. | VALID | Parent real path check per folder, `O_NOFOLLOW` open, `fstat` check (step 2); tests. |
| F10 | Claude other | `worker.test.mjs` asserts `caps === 'patch'`. | VALID (`apps/test-worker/test/worker.test.mjs:197`) | Breaking changes and step 13 change the assertion. |
| F11 | Claude other | Test files over 800 lines would grow. | VALID (`wc -l`: 1,055, 1,554, 753, 1,635) | New test files `book-snapshot`, `routes-snapshot`, `worker-snapshot`, `check-slot-remote-snapshot`, with a helpers module for the wrapper tests (step 8). |
| F12 | Claude other | Step 8 unclear whether the download runs inside `serial(key)`. | VALID | Only the folder take runs inside it (step 13, Deviations). |
| F13 | Claude other | The fixed git settings cover only add and commit. | VALID | Every git call of the build gets them (step 11). |
| F14 | Claude other | Root check: realpath both common dirs; check only patch offers (2 s offer limit). | VALID | Step 7; test with a `/var` symlink root and a clean offer. |
| F15 | Claude other | `contracts.md` is below the linked `skills/` folder. | VALID | Hard rules text corrected. |
| F16 | Claude other | `docs/roadmap.md` has no link to the parent yet. | PARTIALLY VALID | A lead chat may write only `.plans/` files; Context names step 15 as the place of the link. |
| F17 | Claude other | Mixed upgrade (new check-slot.mjs, old check-slot-remote.mjs). | VALID | One sentence in Hard rules. |
| F18 | Claude other | Steps 2, 7, 8 too long. | VALID | Split into steps 2–4, 10–12, 13–14. |
| F19 | Claude edge | FIFO or socket blocks `readFile`. | VALID | `O_NONBLOCK`, type check; FIFO test. |
| F20 | Claude edge | A registered submodule that is not checked out. | VALID | A `-` line of `git submodule status` fails the build; test. |
| F21 | Claude edge | 120 s manifest wait can run out while builds queue. | VALID | Wait raised to 300 s; test. |
| F22 | Claude edge, Codex edge | A test changes a kept file with the same size and change time. | VALID | The worker hashes every kept file (no stat shortcut); test with `utimesSync`. |
| F23 | Claude edge, Codex other | Tests that read origin or the history see a one-commit repo. | VALID | Decision text, docs step 15, Harness constraints. |
| F24 | Claude edge | macOS folds names to `.git` (trailing dots, ignorable characters). | VALID | `entryOk()` rule extended (step 1); tests. |
| F25 | Codex other | POST gone and unknown tests not listed. | VALID | Added to worker-port tests. |
| F26 | Codex other | Real-worker speed needs the post-merge check. | VALID (no change) | Already in Harness constraints and step 18. |

Found by only one validator: Claude F3, F10–F14, F17–F21, F24; Codex F4, F6, F7, F8.

## Validation response

All blocking findings of both reports are VALID and fixed in the plan. No finding needs an owner decision; the open owner decisions of the parent plan stay open. Lane unchanged: `full (R1 size: 10 files, limit 4)`.
