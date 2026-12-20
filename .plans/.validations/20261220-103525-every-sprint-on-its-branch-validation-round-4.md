# Validation round 4: 20261220-103525-every-sprint-on-its-branch

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES, no blocking issue)
- Codex: ON (`-validation-codex-4.md`, NEEDS REWORK)
- Regressions of round 3 edits: one. The round 3 note on a reused branch said the first tick merges the base because there is no merge entry; a saved same-day entry of the same sprint name can skip that merge (X2/X3). Fixed this round by a fast-forward of the reused branch.

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| X1 | Codex | sprint-status.mjs would import writeIfUnchanged from the conductor feature; the KNOWN_USES guard fails | VALID | Step 6: passed in as an argument; `features.test.mjs` added to How to verify. |
| X2 | Codex | An old sprint branch merged into the base passes the ancestor check | VALID (new evidence: same-day merge state) | Step 4: an ancestor branch is moved forward to the base tip with a lease push (no work lost). Test added. |
| X3 | Codex | Merge state is saved per sprint name; a same-day entry skips the merge | VALID (REGRESSION of round 3 note) | Same fix as X2: the reused branch starts at the base tip. |
| X4 | Codex | A queued old base-sprint confirm event would read as branched under the new intro | VALID | Step 11: its own event line. Test row. |
| X5 | Codex | Watcher ownership can change during the git work | PARTIALLY VALID | Step 7: ownership checked again before the write; 409 when lost. The event rule (holdsLock) stays as today. Test added. |
| X6 | Codex | Shared post() alerts every output answer | PARTIALLY VALID | Step 15 states that the shared alert stays (as for every button) and the dialog shows the same text. |
| X7 | Codex | Browser test names the real dashboard | VALID | Read only there; Confirm only on the test dashboard. |
| X8 | Codex | Live inventory not verified | RAISED BEFORE (round 1, X9) | No change. |
| C1 | Claude | A late good answer can close a Board or PO form in the same #boarddlg | VALID | Step 15: `form.isConnected`. Test. |
| C2 | Claude | Double message (alert and dialog) | VALID | Same as X6. |
| C3 | Claude | How the listener learns of the close; fake close() must send close | VALID | Step 15 and the page test line. |
| C4 | Claude | File-edit test: edit once, change the size | VALID | Test line. |
| C5 | Claude | Name the existing conductor-pure rows (lang-demo) and the `--kind short|long` entry | VALID | Test line rewritten. |
| C6 | Claude | Keep the KINDS check | VALID | Test line. |

Only Codex found X1 to X7. Only Claude found C1, C3 to C6.

## Validation response

All valid findings applied. No owner decision. Lane: `full (R1 size: 24 files, limit 4)`.

## Final edits check

`diff -u .plans/.validations/20261220-103525-every-sprint-on-its-branch-pre-round-4.md <plan>` read hunk by hunk.

- Citations: `features.test.mjs` exists at `apps/dashboard/test/features.test.mjs`; `redact` is in `apps/dashboard/core/watch.mjs` (routes.mjs line 30 imports it there); `writeIfUnchanged` comes from `../conductor/conductor.mjs` (routes.mjs line 29); `post()` alerts `output` (`page/js/main.js`, `post()`); the conductor-pure rows use `lang-demo` and the intro list has `'--kind short|long'` (checked).
- Cross-references: no step was added, removed or renumbered.
- Propagation: the forward move of a reused branch was in step 4 and the tests, but not in the docs step. Fixed: step 18 (Steps section) now says an existing branch with no own commit is used and moved forward to the base tip. The writeIfUnchanged argument is in step 6, the Mirror line (Reference implementation) and the build call; the Wiring paragraph names only context keys, which did not change.
- Unresolved problems: none.
