# Validation round 1 — 20261130-190821-browser-test-flow-library-sonnet-logs

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions: none (first round)

## Findings

| # | Source | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| C1 | Claude | SendMessage to a finished subagent is forbidden in the pipeline | VALID | `skill-auto-pipeline/SKILL.md:37` (template) "Never send a `SendMessage` correction to a helper that has finished" | D5 + step 12: one new Sonnet subagent per round, with the report, `items.json` and `QA_DIR` of the round before |
| C2 | Claude | "items 3–5 in one subagent" contradicts "you fix item 4" | VALID | `skill-3-test/SKILL.md` Step 2.5 items 3–6 | Step 12: the session does items 1, 2, 4, 6; item 3 runs in the subagent; item 5 starts a new one |
| C3 / X2 | both | `saveJson("log-<n>.json")` gives `.json.json` | VALID | `lib.mjs` → `saveJson()` appends `.json` | The file is written by `saveRunLog()` with its own full name |
| C4 | Claude | the new `resolve` case needs `needsAjv` | VALID | `test/browser-usability-profile.test.mjs` → `needsAjv`, the existing `resolve` test | Step 8 + Tests |
| X1 | Codex | the saved log can hold secrets (bodies, URLs, console text) | PARTIALLY VALID | `collectLog()` keeps 300 chars of each 4xx/5xx body and the full URL; local test data only, but tokens can appear | `redactLogText()` + redaction in `saveRunLog()`, with tests. Not applied to the in-memory summary scripts already use |
| X3 | Codex | entries have no step, so the report cannot name it | VALID | `collectLog()`: only `requests` uses `log.segment` | Step 3: `step: log.segment` on each entry, read before the first `await` |
| X4 | Codex | a library in a `QA_HOME` store cannot run in place through `run.mjs` | PARTIALLY VALID | `run.mjs` roots: temp folders and `~/.claude/browser-usability-test` | D1 + step 9: copy to the scratchpad when the store is moved; `run.mjs` does not change (a new root from an env value would widen what it runs) |
| X5 | Codex | no executable check of `close()` saving | VALID | Harness constraints pointed to a check that did not exist | Save, numbering, redaction and failure moved into `saveRunLog()` with unit tests; `close()` only wires them; the first pipeline browser test shows the wiring |
| X6 | Codex | counting `<n>` up can collide between scripts | VALID | no allocation rule | `wx` exclusive create + next `<k>` on `EEXIST`, time and pid in the name; tested |
| N1 | both | double 429 warning; stdout of `smoke.mjs` and `api.mjs` no longer clean | VALID | `smoke.mjs` "summary JSON on stdout"; `api.mjs` prints `HTTP <status>` | `summarizeLog(log, { warn })`; the count line goes to stderr, as `step()` does |
| N2 | Claude | the subagent brief needs the command rules and "Rules for every run" | VALID | `skill-3-test/SKILL.md` Step 2.5 command paragraph and rules block | Step 12 brief lists them |
| N3 | Claude | Wiring table names only `summarizeLog` | VALID | step 2 re-exports `logLine` | Wiring table |
| N4 | Claude | the `about` rule is unclear | VALID | — | Step 5: the first line when it starts with `//`, else "" |
| N5 | Claude | the docs test allows only `projects/<project>/` store paths | VALID | `test/browser-usability-profile.test.mjs` docs test | Step 9 says so; Hard rules |
| N6 | Claude | the rendered `.claude/skills/skill-3-test` copy changes only at the next upgrade | VALID | `.claude/` is owner-only in a headless run | Note after the steps: the run report lists it under Open items |
| N7 | Codex | add a rendered-template test | INVALID | no bootstrap test asserts Step 2.5 text (Claude checked `bootstrap-project.test.mjs`); a `grep` in How to verify checks the line | none |
| E1 | Codex | edge cases: fail before `close()`, events during close, unreadable or folder entries, old logs in `QA_DIR`, failed save | VALID | — | Step 4 (events after close are not saved; a failed save prints "(not saved)"), step 5 (files only, unreadable left out), step 9 ("no log", new `QA_DIR` per run) |

Only Codex found: X1, X3, X4, X5, X6, E1. Only Claude found: C1, C2, C4, N2–N6.

## Validation response

Accepted and applied: C1, C2, C3/X2, C4, X1 (partly), X3, X4 (partly), X5, X6, N1–N6, E1. Rejected: N7 (no test asserts the template text; the grep check covers the line). No owner decision needed.
