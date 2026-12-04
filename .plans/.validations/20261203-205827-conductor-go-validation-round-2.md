# Validation round 2 — 20261203-205827-conductor-go

- Claude: ON (`20261203-205827-conductor-go-validation-claude-2.md`, APPROVE WITH CHANGES)
- Codex: ON (`20261203-205827-conductor-go-validation-codex-2.md`, NEEDS REWORK)
- Regressions of round 1 edits: 1 — the round 1 step split left step 1 and step 7 as the same step (both map `ledgerState()` projects); fixed this round (step 7 removed, steps renumbered).

## Findings

| # | Raised by | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | A failed fetch lets a commit through that cannot be pushed; local base diverges | VALID | `conductorLaunch()` fetch is best effort | D4: explicit refspec fetch must succeed, else 409 and no commit; test "Fetch fails" |
| F2 | Codex (blocking 1) | The watcher's pull can run inside the fetch-to-push sequence | VALID | `pullRoot()` in `server.mjs` | D8: shared `rootGitBusy` set over the whole sequence, `pullRoot()` skips while busy; D5 `HEAD^` = verified sha check; test of two pushes at once |
| F3 | Codex (blocking 2) | The unstage on failure drops the owner's own staged entries of those paths | VALID | `git reset -- <paths>` | D5: unstage only paths that were not staged before; test "Commit fails" |
| F4 | Codex (blocking 3) | Fetch and push refspecs not explicit; push not bound to the verified commit | VALID | — | D4 fetch refspec; D7 `git push origin <sha>:refs/heads/<base>` |
| F5 | Codex (blocking 4) | `redact()` is pattern-based; git/hook output should not reach the caller | VALID | `watch.mjs` `redact()` | D7: fixed cause texts only; stderr only in the server log through `redact()`; test asserts no hook output in the answer and `[redacted]` in the log |
| F6 | Codex (blocking 5) | The go note is lost when the ledger is longer than `LEDGER_MAX` | PARTIALLY VALID | `ledgerState()` reads the first `LEDGER_MAX` bytes; true of every note since 3a | Recorded as a known limit in Context (pre-existing, follow-up for the owner); no change of the ledger reader in this plan |
| F7 | Codex (blocking 6) | No protocol when the hash record write fails | VALID | `jumpConfirm()` | D6: record first, a failure is logged and the plan is untrusted (needs a log), never a 500 |
| F8 | Claude, Codex | Unit test cites step 7; the intro is a later step | VALID | — | "Fails without step 9" after the renumbering |
| F9 | Claude | Steps 1 and 7 duplicate | VALID (REGRESSION of round 1) | — | step 7 removed, renumbered; Breaking changes cites step 10 |
| F10 | Claude | The push-fail test cannot fail without `redact()` | VALID | hook output arrives as `remote: …` | D7 + test: log holds `[redacted]` |
| F11 | Claude | `outdated` line has no real test; `upgdemo` has no group; `dash.mjs` exports nothing | VALID | `dashboard.test.mjs` upgdemo fixture | D10: pure `upgradeLine()` / `contractsLine()` in `conductor.mjs` with unit tests; useless e2e assertion removed |
| F12 | Claude | `subWorld()` web repo has no git identity | VALID | `watcher.test.mjs` contracts block | step 12 |
| F13 | Claude | Affected files and steps disagree on test files | VALID | — | Affected files and Hard rules aligned |
| F14 | Claude | A failed fast-forward is reported as "differs" | VALID | — | D4 own 409 text |
| F15 | Claude | Longer-name rule must use `proj.doneDir` | VALID | registry can move `doneDir` | D5 |
| F16 | Claude, Codex (edge) | Duplicate slugs; overlapping prefixes | VALID | — | D4 dedupe, D5 each file once; test with a duplicate |
| F17 | Claude (edge) | commit-msg hook rejects; slow pre-push hits the 120 s `gitIn()` timeout | PARTIALLY VALID | `gitIn()` timeout 120000 | commit-msg covered by "Commit fails"; a timeout is a push failure with the cause `git push failed` and the after-fetch check of D7 |
| F18 | Codex (edge) | Push went through but the client saw an error | VALID | — | D7: fetch again and compare with the sha |
| F19 | Codex (edge) | Hook adds a `.plans/` path | VALID | — | D5: the commit may hold only the selected paths |

Only Claude found F1, F9–F15, F17. Only Codex found F2–F7, F18–F19.

## Validation response

All blocking findings are fixed in the plan except F6, which is a pre-existing limit of the ledger reader for every note; the plan records it, and it goes to the owner as a follow-up. No owner decision is needed.
