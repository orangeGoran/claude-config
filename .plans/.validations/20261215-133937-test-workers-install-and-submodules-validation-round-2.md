# Validation round 2 — 20261215-133937-test-workers-install-and-submodules

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, 0 blocking; all round-1 fixes F1–F21 found in the plan)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK, 3 blocking)
- Regressions from round 1 edits: none found by the validators. Raised before: 0.

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| G1 | Codex B1 | A dropped busy folder number can be used again while a crashed child still writes | VALID | Durable `next` counter file; numbers never reused; test |
| G2 | Codex B2 | `runStep()` gives only a code; a timed-out step that exits 0 passes | VALID | `{ code, timedOut }`, group SIGKILL after a timed-out leader; test |
| G3 | Codex B3 | Busy mark written after `git worktree add` | VALID | Mark and counter written before the add; decision + step 8 |
| G4 | Codex SF | Shell quoting of the gh path | VALID | Only `[A-Za-z0-9._/+-]` paths accepted, else exit 2; test |
| G5 | Claude SF1 | Stale `.install-key` of a reused number | VALID | New folder deletes a left key; orphan files deleted in `warmFolders()` |
| G6 | Claude SF2 | Delete order on drop; an error in `warmFolders()` stops `main()` | VALID | Folder first, marks after; per-folder errors logged and skipped |
| G7 | Claude SF3 | Fake gh PATH also hides git; no test for git < 2.31 | VALID | Bin folder with git symlink; fake old git case |
| G8 | Claude SF4 | `--is-inside-work-tree` walks up | VALID | `--show-toplevel` equals the real path; number names only |
| G9 | Claude SF5 | `(describe)` of submodule status changes the key | VALID | Cut off; test with a moved tag |
| G10 | Claude SF6 | Wiring/Breaking miss `folders` and `warmFolders()` | VALID | Rows added |
| G11 | Claude SF7 | `test/check-slot-remote.test.mjs` uses the old text | VALID | Breaking changes, step 12, Affected files, How to verify |
| G12 | Claude SF8 | `worker.test.mjs` over 800 lines | VALID | New `warm-folders.test.mjs` + `worker-helpers.mjs` |
| G13 | Claude SF9 | `worker()` helper needs a `home` option | VALID | In the helpers move |
| G14 | Claude edge | gh keychain in SSH/service | VALID | Guide line in step 13 |
| G15 | Claude edge | Setup logs of dropped folders stay | VALID | Deleted with the folder |
| G16 | Claude edge | stop() while done is sent drops the folder | VALID (no change in design) | Named in step 8 |
| G17 | Claude edge | Install env and `CI` | VALID | `CI` deleted as for the test run |
| G18 | Claude outside | `docs/roadmap.md:44` stale ("Four plans") | OUT OF SCOPE | Reported to the owner; not a plan edit |
| G19 | Codex NB | Real gh/pnpm need the owner check | VALID (no change) | — |

Found by one validator only: G1–G4 (Codex), G5–G17 (Claude).

## Final edits check

- Problem found: the decision "a refusal before any child step (for example `old wrapper`) gives its folder back" contradicted step 10, where the wrapper check ran after the submodule and install steps. Fix: step 10 moves the `check-slot-remote.mjs` check before the submodules; the order line of "Merge order" (Context) and the parent plan item 6 now say checkout → patch → wrapper check → submodules → install → run.
- Cross-references checked: "step 5", "step 8", "step 12", "step 13" still point at the right steps; the decision names used in steps 6 and 8 exist.
- Unresolved: none.

## Validation response

All blocking and should-fix findings applied. No owner decision needed. Status: READY (round 2 edits self-checked).
