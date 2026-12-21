# Validation round 3: 20261221-130725-test-worker-snapshot-transport.md

Run after the owner decision 1A (no size limit per run, no file-count limit; one limit of 32 MB per file for the batch format). One round (`--max-rounds 1`).

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-3.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-3.md`)
- Regressions: none (Claude checked that 1A is applied the same way in every section and that no removed constant is named).

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | The immediate reservation call of `takeReserved()` (template check-slot.mjs, offer step) does not pass the snapshot flag. | VALID | Step 9: both callers pass it; the wrapper tests cover both paths. |
| F2 | Codex B2 | Cleanup relies on a `.gitignore` that a test can change; `git add -A` skips tracked-but-ignored list files. | VALID | Build order changed: write the list first, new repo, `git --literal-pathspecs add -f` of exactly the list's paths, commit, then `git clean -ffdq` (Decisions, Goal step 7, step 12); tests for a changed `.gitignore`, a tracked-but-ignored file and a `*` in a name. |
| F3 | Codex B3 | `gitRaw` has a 64 MB buffer and a 60 s timeout, and the worker gives up after 300 s: a run can fail by its size, against 1A. | VALID | The two `ls-files` calls read a stream (`spawn`, `nulSplit()`), no ceiling; the worker waits while it gets 202; builds of dropped ids are stopped or skipped (Decisions, steps 3, 4, 11); tests. |
| F4 | Codex B4 | A 1 s timeout per git call does not bound the root check inside the 2 s offer limit. | VALID | One deadline of 1 s for the whole check (Decisions, step 7); test with a slow `gitRaw` and two candidate projects. |
| F5 | Claude 1 | "Node Buffer limit" half sentence is wrong. | VALID | Removed; the memory reason stays. |
| F6 | Claude 2 | `request()` with no `rawMax` can throw outside its `try` on a huge list and stop the worker. | VALID | `rawMax` `buffer.constants.MAX_STRING_LENGTH` and `JSON.parse` in a `try` → `snapFailed` (step 11); test. |
| F7 | Claude 3 | `listOk()` parent-folder check could be quadratic on 150,000 entries. | VALID | One Set of folder prefixes (step 1). |
| F8 | Claude 4 | `waitMs` was the only bound on a build; a build of a gone job held the queue. | VALID | Same fix as F3. |
| F9 | Claude 5 | A full disk gives `setup failed`, not `snapshot failed`. | VALID | Write errors map to `snapFailed` (steps 11, 12); test with a stage path that is a folder. |
| F10 | Codex other | Keep the post-merge measurement on the real worker. | VALID (no change) | Already step 19 and Harness constraints. |

Found by only one validator: Codex F1–F4; Claude F5–F9.

## Validation response

All findings fixed in the plan. No owner question. Lane unchanged: `full (R1 size: 10 files, limit 4)`.

## Final edits check

- Diff of `-pre-round-3.md` against the plan read hunk by hunk. No step was added or renumbered; the step citations (16, 18, 19) still point at docs, upgrade and restart.
- Propagation checked: the build order in Goal step 7, Decisions, step 12 and the worker tests; the stream list in Decisions, step 3, Wiring (`nulSplit()`) and the tests; no `waitMs` or 300 s left (grep); the root check deadline in Decisions, step 7 and the routes test; the 32 MB reason with no Buffer claim.
- Fixes made in this check: none needed. Unresolved: none.
