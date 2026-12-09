# Validation round 3 — 20261209-104406-lessons-from-run-signals.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `.plans/.validations/20261209-104406-lessons-from-run-signals-validation-claude-3.md`
- Codex (validate-plan): ON — NEEDS REWORK — `.plans/.validations/20261209-104406-lessons-from-run-signals-validation-codex-3.md`
- Regressions from step a (round 2 edits): none found. Claude checked every test value against the step rules and confirmed the round 2 changes are consistent.

## Findings

| # | Raised by | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| H1 | Claude (blocking) | A secret attached to a short flag survives (`mysql -phunter2-test`, `curl -uana:…`); word 1 is checked only with a `/`; only `NAME=value` words has no rule | VALID | plan Step 1 | Step 1: short flag keeps `-` + first letter; long flag `/^--[a-z][a-z0-9-]*$/` else `--(flag)`; every word 1 checked, else `(command)`; only `NAME=value` → `Bash (unknown)`; Context; tests |
| H2 | Claude (blocking) | The Commands row is lost at the next bootstrap upgrade: repo rows come from `.claude/bootstrap.json` `stack.extraCommands` | VALID | `skills/bootstrap-project/scripts/render.mjs` line 622; `.claude/bootstrap.json` insights entries (lines 122–129) | Step 12: rendered row form + owner-by-hand `bootstrap.json` entry (a headless run cannot write `.claude/`); Affected files; Wiring |
| H3 | Codex (blocking) | Keys can hold private plain words (`./client-secret`, `git confidential`, a word of a stopped reason, a `needs you:` kind) | PARTIALLY VALID | The run log already holds free text of the same kind today (`slug`, 80 characters of `status`, `insights.mjs` `reportFields()`), under `~/.claude/` (owner decision: the list is private). Credentials are the real risk and H1 closes the value forms. A full allowlist of every command name would drop real lessons (custom scripts). | Context states the exact guarantee (no argument values, fixed key forms; a plain word can be private and stays local); the publish rule goes to plan 2 (parent plan item 2: aliases, no key text in a public file without the owner's go) |
| H4 | Codex (blocking) | A missing report vs a report with no Timeline: the previous `needsYou` can be erased | VALID | plan Step 4 | Step 4: both keep the previous part and `cut`; tests |
| H5 | Claude (should fix) | A new run can wait about 100 ticks, not "a few" | VALID | `server.mjs` watcher `maxBytes: 40e6` | Breaking changes; Hard rules: `--migrate` once after the restart, both under Open items |
| H6 | Claude (should fix) | Context and Step 3 disagree on the `needs you:` kind | VALID | plan Context vs Step 3 | Context now says: the pipeline writes a policy kind; the key keeps 1–4 plain words, else `(other kind)` |
| H7 | Claude (should fix) | Unquoted line end and single `&` are compound | VALID | — | Step 1; tests |
| H8 | Claude (should fix) | Step 10: UTC or local; even-count median; valid `--min-runs`/`--limit`; `last` with bad dates | VALID | — | Step 10; tests |
| H9 | Claude (should fix) | Step 8 does not name all `v: 2` assertions (lines 108, 962, 979); one grep for two files passes when one has the text | VALID | `test/insights.test.mjs` 108, 962, 979 | Step 8 names them; How to verify has one grep per file |
| H10 | Claude (edge) | `stoppedKey()` is case-sensitive; `statusOutcome()` is not | VALID | `insights.mjs` `statusOutcome()` (line 49) | Step 10: any case; test |
| H11 | Codex (concern) | The watcher test that reads the ledger is not in the consumer list | INVALID (no change needed) | `apps/dashboard/test/watcher.test.mjs` near line 1988 checks `cost` only; `grep` finds no `v` assertion | none |

Only Claude found: H1, H2, H5–H10. Only Codex found: H3, H4, H11.

## Validation response

All blocking findings are applied (H1, H2, H4) or applied in part with evidence (H3). No owner decision is needed: H3 keeps the owner's decision "the list is private" and moves the publish rule to plan 2, which the parent plan already gives to the conductor.

Round 3 has accepted fixes → round 4 (the last).
