# Validation round 2: 20261214-145213-test-workers-uncommitted-changes

- Claude: ON (APPROVE WITH CHANGES, 0 blocking, 8 should-fix, 3 edge cases)
- Codex: ON (APPROVE WITH CHANGES, 1 blocking, 3 should-fix, 2 edge cases)
- Regressions from round 1 edits: none. Checked the diff pre-round-1 → pre-round-2: citations are by symbol; no step was renumbered; the empty-patch, limit, 409 and `gone` fixes reached Context, Contracts, Endpoint access, Steps and Tests. Claude round 2 also confirmed the round-1 fixes are in the plan.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Codex (B1) | How to verify lacks `changelog-validate.mjs --base origin/main` (changelog.d/AGENTS.md) | VALID | Added; allow rule exists in `.claude/settings.json` |
| F2 | Claude 1 | Coordinator 30 s window counts from reservation, wrapper from upload end; worst case ~41 s | VALID | 30 s for the upload, then 20 s for the confirm; Context, Contracts, step 6, book test |
| F3 | Claude 2 | `git diff --cached` reads user config (noprefix, color, ext diff) | VALID | `git diff-index --cached -p --binary --full-index --no-textconv --no-ext-diff`; test |
| F4 | Claude 3 | 413 and 400 on upload map to `error` → endless loop | VALID | New kinds `big` and `bad`, both stop offering; messages; tests |
| F5 | Claude 4 + Codex SF1 | Patch past `maxBuffer` reported as build failed | VALID | `ERR_CHILD_PROCESS_STDIO_MAXBUFFER` → too big; test |
| F6 | Claude 5 | 400 of `/worker/patch` missing in Endpoint access and Contracts | VALID | Added |
| F7 | Claude 6 | `bytes` is a Buffer in one place and a number in another | VALID | `book.patch(id, { sha256, data })` |
| F8 | Claude 7 | Store-full test needs 64 MB Buffers | VALID | `makeBook({ patchStoreMax })` |
| F9 | Claude 8 | Parent plan not updated | VALID (same as round 1 F16) | Lead updates the parent after the loop |
| F10 | Claude edge | `spillable()` runs once; a run dirtied while waiting sends a clean offer | VALID | `spillable()` before each offer; Context, step 4, test |
| F11 | Claude edge | Inherited `GIT_*` env breaks the build | VALID | `gitEnv()` drops caller `GIT_*`; test |
| F12 | Claude edge | Nested `.git` folder → gitlink, worker cannot apply | VALID | Gitlink in patch → build failure; test |
| F13 | Codex SF2 | Re-check plan-1 code after merge | RAISED BEFORE (round 1, F5) | none |
| F14 | Codex SF3 | Test the upload through the real request handler | PARTIALLY VALID | Step 10 adds one case when the merged plan-1 harness allows it; Harness constraints |
| F15 | Codex edge | Clean/smudge filters and line endings | PARTIALLY VALID | Context: same result as a commit and a checkout; no fallback needed |

Only Codex found F1, F14, F15. Only Claude found F2–F4, F6–F12.

## Validation response

Applied F1–F8, F10–F12, F14 (conditional), F15 (Context note). F13 raised before. F9 goes to the parent plan.

## Final edits check

Read `diff -u pre-round-2 plan`. Each hunk does what its finding asked. Checks:
- Citations: no new `:line` citations.
- Cross-references: no step renumbered; "step 10" and "step 1" references still point at the right steps.
- Propagation: the confirm window (Context, Contracts, step 6, book test) agree; the upload kinds (Contracts, step 5, tests) agree; `book.patch` signature (Reference implementation, step 6) agree.
Problems found: 1. The Goal example (step 4 of the example) still named `git diff --cached` and a fresh temporary index after F3. Fix (section Goal): it now names the temporary copy of the index, `git diff-index --cached -p --binary --full-index`, and the background build. Checked again: no other place names the old command. Unresolved: none.
