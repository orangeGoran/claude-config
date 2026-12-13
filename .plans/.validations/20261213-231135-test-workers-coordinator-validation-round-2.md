# Validation round 2 — 20261213-231135-test-workers-coordinator

- Claude: ON (`-validation-claude-2.md`, APPROVE WITH CHANGES, 2 blocking, 11 should fix)
- Codex: ON (`-validation-codex-2.md`, NEEDS REWORK, 6 blocking)

## Regressions (step a: round 1 edits)

- R1 (found by Claude, F1 below): the round 1 reserve → withdraw → confirm fix had no part state between withdraw and confirm, so the gone path could put the part back while confirm was still tried. Fixed in round 2 (`confirming` state).
- No other regression: the round 1 citations were by symbol; the step numbers 1–15 were checked; the fixes reached Contracts, Steps, Tests and Affected files.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude | no state between withdraw and confirm; the gone path re-adds the part | VALID (REGRESSION of round 1) | the gone scan in the poll loop of `main()` re-enqueues a `wait` part with no ticket file | `offering` / `confirming` states skipped by the gone scan, the run start and `ticketsAhead()`; test with a lost first confirm |
| F2 | Claude | the routes and worker tests can touch the real pool and `~/.cache/claude-test-worker` | VALID | `poolDirOf()` falls back to `~/.cache/claude-check-slots` | temp `CENTRAL`, `CHECK_SLOT_DIR` and `--home` named in the Tests |
| F3 | Codex | the worker accepts a sha only a deleted branch had | VALID | `git cat-file -e` checks only the object | `git fetch --prune` + `git branch -r --contains <sha> --list 'origin/*'`; test |
| F4 | Codex | a lost offer answer and a dropped reservation leave the wrapper with a dead id | VALID | — | 410 `expired` for a known dropped id; the wrapper takes `<try>` + 1; tests |
| F5 | Codex | the client cannot tell 204 from a network error | VALID | — | `offerPart()` gives `reserved | none | expired | error`; tests for both timings |
| F6 | Codex | any `bind` can expose the token | VALID | — | `bind` only a local Tailscale (`100.64.0.0/10`, `fd7a:115c:a1e0::/48`) or loopback address; tests |
| F7 | Codex | the worker sends its token to any URL or redirect | VALID | — | `--url`: http only to Tailscale or loopback addresses, else https; `redirect: 'error'`; tests |
| F8 | Codex | the Commands row must ship in the same change | PARTIALLY VALID | root AGENTS.md "Add it here … in the same change"; `.claude/` is owner-only in a headless run; the row needs no allow rule (no run starts it) | step 15: owner, by hand, on the PR branch before the merge; step 16 keeps the after-merge setup |
| F9 | Claude (should fix) | `DONE_RE` not exported; an import of `check-slot.mjs` from the client hangs | VALID | the entry module is in its top-level `await main()` | `DONE_LINE_RE` export passed as an argument; the client imports nothing from `check-slot.mjs` |
| F10 | Claude (should fix) | cancel when confirm times out and on a pool error | VALID | — | steps 4 and 5 |
| F11 | Claude (should fix) | the worker must stop a job on a 404 beat | VALID | the job book is empty after a dashboard restart | Contracts beat answer; step 11 |
| F12 | Claude (should fix) | `/var` vs `/private/var` breaks the root replace | VALID | macOS temp paths | `realpathSync()` of the job folder |
| F13 | Claude (should fix) | 5 MB body too small for 4 MB of escaped output | VALID | — | 12 MB body limit; 13 MB test |
| F14 | Claude (should fix) | `remote.json` stays after a stop | VALID | `server.mjs` has no shutdown hook | delete a left file at start with no `bind` (pid rule) |
| F15 | Claude (should fix) | a `one` run with absolute paths fails on the worker | VALID | — | step 2b: no offer; test |
| F16 | Claude (should fix) | `git --no-optional-locks status` | VALID | apps/dashboard AGENTS.md "A background git check takes no lock" | step 2 |
| F17 | Claude (should fix) | the process/console import test | VALID | `test/bootstrap-project-pipeline-skill.test.mjs` core script list | Affected files, step 2, How to verify |
| F18 | Claude (should fix) | route tests for cancel and `GET /api/workers` | VALID | — | routes test |
| F19 | Codex (edge) | stop during clone or fetch | VALID | — | `stopped` flag checked before each setup step; test |
| F20 | Codex (edge) | two dashboards share a pool | VALID | — | `pid` in `remote.json`; delete only own or dead pid; tests |
| F21 | Codex (edge) | multibyte cut | VALID | — | cut at a UTF-8 character start; test |
| F22 | Codex (concern) | real two-computer check | VALID (no change) | — | owner's first try (step 16) |

Found by only one validator: Claude F1, F2, F9–F18; Codex F3–F8, F19–F22.

## Validation response

All blocking findings are accepted (F8 partly: an owner step on the PR branch, no allow rule). No owner decision was needed.
