# Validation round 2: 20261221-130725-test-worker-snapshot-transport.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-2.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-2.md`)

## Regressions (step a, round 1 edits)

- REGRESSION R1: Context said "step 12 adds the link" after the round 1 renumbering; the docs step was step 15. Fixed before the validators ran (now step 16 after this round's split).
- All 26 round 1 fixes checked by the Claude validator: present, none broke another part.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex B1 | Read confinement races: cached parent check, then a path open. | PARTIALLY VALID (Node has no `openat()`) | No cache; parent real path checked before and after each read; device and inode of the handle compared with a new `lstat`; residual race documented in Decisions and Harness constraints. |
| F2 | Codex B2 | A commit per job grows history, but the plan says one commit. | VALID | The build deletes `.git` after `git clean` and makes a new repo with one commit (Decisions, Goal, step 12); test after three builds. |
| F3 | Codex B3 | The 409 test expects a dropped folder, but the keep rule keeps it before `onBuild()`. | VALID | Lifecycle decision: a refusal before the build keeps the folder; the e2e test now expects folder 1 reused. |
| F4 | Codex B4 | `changelog-validate.mjs` is not in the Commands table or package.json. | PARTIALLY VALID | Removed from How to verify; `/changelog-entry` (step 17) runs the validator. No AGENTS.md change (out of scope). |
| F5 | Claude B1 | `git ls-files --others` never lists a FIFO, so the FIFO test stays green-less. | VALID | The FIFO is a tracked path made again with `mkfifo`; extra `readEntry()` case with a stubbed `lstat`. |
| F6 | Codex other | The example replaces `workers.json` and would drop the token. | VALID | Goal step 1, docs step 16 and step 19 say "add to the existing file". |
| F7 | Codex other | No test connects the real worker, port and snapshot module. | VALID | One integration case in `worker-snapshot.test.mjs`. |
| F8 | Codex edge | Handler errors in the worker port have no catch. | VALID | 500 `{ error: "snapshot error" }`, test. |
| F9 | Claude other | No test hooks for the 300 s wait and the small limits. | VALID | `sleep`, `waitMs`, `limits` options (steps 1, 3, 4, 11). |
| F10 | Claude other | `makeSnaps()`: joining a running build, `drop()` caller, idle trigger. | VALID | Step 4 and step 6 (`drop()` on a gone job). |
| F11 | Claude other | Every file rewritten each job. | VALID | Files with the list's SHA-256 and mode stay in place (step 11); change-time test. |
| F12 | Claude other | `gc.auto`, git older than 2.32 ignores `GIT_CONFIG_GLOBAL`. | VALID | `-c` options on every build git call (step 12). |
| F13 | Claude other | No symlink check before a delete or hash of a kept path. | VALID | Steps 11 and 12. |
| F14 | Claude other | The list is read with no size limit. | VALID | `SNAP_LIST_MAX` with `rawMax`; test. |
| F15 | Claude other | Open error, thrown request, gunzip error unmapped. | VALID | Mapped (steps 2, 11, 12); tests. |
| F16 | Claude other | `hand()` should decide by `j.snap`. | VALID | Step 5; tests for both directions. |
| F17 | Claude other | Breaking changes names `book.test.mjs` as a `capsFit` caller. | VALID | Text fixed. |
| F18 | Claude other | `/var` symlink case does nothing on Linux. | VALID | The test makes its own symlink. |
| F19 | Claude other | A bad `root` gives 400 and stops the run's spills. | VALID | A bad `root` is dropped (Contracts, step 7). |
| F20 | Claude other | Import from `apps/test-worker`; `worker.mjs` split; step 11 long. | VALID | Deviation line, Context open item, step split (11 and 12). |
| F21 | Claude edge | Local parts write files during a remote download → 409 and no more spills. | VALID | Stated in the Goal. |
| F22 | Claude edge | A submodule that is not checked out now gives `snapshot failed`. | VALID | The root check keeps the patch path for it (Decisions, step 7, docs, test). |
| F23 | Claude edge | Two projects with the same origin. | VALID | `projectEntriesOf()` tries each; test. |
| F24 | Claude edge | A non-UTF-8 file name is skipped silently. | VALID | U+FFFD → failed (steps 1, 3); test. |
| F25 | Claude edge | The root check runs in the 2 s offer limit. | VALID | 1 s timeout per call, 5 min cache (Decisions, step 7). |

Found by only one validator: Codex F1–F4, F6–F8; Claude F5, F9–F25.

## Validation response

All blocking findings fixed (F1 and F4 partially, with reasons). No finding needs an owner decision. Lane unchanged: `full (R1 size: 10 files, limit 4)`.

## Final edits check

- Diff of `-pre-round-2.md` against the plan read hunk by hunk. Step citations checked: Context names step 16 (docs), Harness constraints name step 19 (owner restart) and step 18 (upgrade); no other `step <n>` reference.
- Propagation checked: "one commit" in Goal step 7, Decisions, step 12, docs step 16 and the tests; the folder lifecycle in Decisions, step 14 and the e2e test; `projectEntriesOf()` in step 7 and Breaking changes; the dropped `root` in Contracts, step 7 and the routes test; `ctx.gitRaw(root, args, 1000)` matches `gitRaw(wt, args, timeout)` of `server.mjs`, which `CTX` passes.
- Fixes made in this check: none needed. Unresolved: none.
