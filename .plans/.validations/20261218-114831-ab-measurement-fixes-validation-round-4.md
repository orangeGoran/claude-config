# Validation round 4 — .plans/20261218-114831-ab-measurement-fixes.md

Round 2 of this run (k = 2 of 2, the last round).

- Claude: ON (`-validation-claude-4.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-4.md`, 5 blocking)
- Regressions from round 3 (step a: citations, cross-references, propagation): none. `step 9`, `step 5`, `step 4` references still point at the right steps; the round 3 edits reached Decisions, Breaking changes, Steps and Tests.

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Claude + Codex (blocking) | Planning minutes: one activeMinutes() call over all windows counts the gap between 2 separate windows (up to 10 min, #311: 11:49 → 12:20); A's `wallMin` adds `to − from` per window, so an overlap counts twice | VALID | Round 3 step 7 and step 8 text | Decision: merge windows into intervals, activeMinutes() per interval, wall = interval lengths; step 7 `mergeWindows()`; step 8; step 9 cases (30 min apart, overlap); Unit tests; Wiring |
| F2 | Claude (blocking) | The Glob `pattern` is no longer scanned, so `../../../judge/**` would be missed | VALID | `leakScan()` in `apps/ab-test/metrics.mjs` scans `u.input?.pattern` for Read, Glob and Grep today | Decision and step 3: the Glob `pattern` is a path, only the Grep `pattern` is a search text; step 4 hit; Unit test |
| F3 | Codex (blocking) | A shared `seen` set collides on the anonymous `#<n>` keys of `windowUsage()` | VALID | `windowUsage()`: `byId.set(o.message.id ?? o.requestId ?? \`#${anon++}\`)`, `anon` starts at 0 per call | Decision and step 7: anonymous key `<file>#<line index>`; step 9 case; Unit test |
| F4 | Codex (blocking) | Lexical `..` resolution misses a symlink in the tree that points outside | VALID | `path.resolve` does not follow links | Decision and step 3: resolve the longest existing prefix with `realpathSync`; `ln -s` with a target outside the tree is a hit; step 4 cases (made in a temp folder) |
| F5 | Codex (blocking) | A null variant cost becomes `0` in `summaryOf()` | VALID | `summaryOf()` uses `sumOf()`, which skips non-finite values | Decision and step 12: a null-aware sum, `n/a (k of n measured)` in `summaryTable()`; step 13 case |
| F6 | Claude + Codex (blocking for Codex) | rescan without `--n` loops only over runs with a log, so "skipped (no log.jsonl)" never prints | VALID | Round 3 decision and step 10 text | Decision and step 10: every `runs/b-<k>` folder; step 11 case with both kinds of skip |
| F7 | Claude | `writeSideA()` should keep the old `tests` only when it is not null | VALID | — | Decision and step 8; step 9 case |
| F8 | Claude | The Minutes cell of an old B file with no `activeMin` | VALID | — | Decision: wall plus planning, marked `(wall)`; step 13 case |
| F9 | Claude | The Bash tokenizer misses `;`, `&&`, `|`, `(`, `)`, `<`, `>` (`cat <../../../ticket.json`) | VALID | — | Decision and step 3; step 4 hits |
| F10 | Claude | A heredoc body fed to a shell must be scanned | VALID | Same reason as `bash -c` | Decision and step 3; step 4 hit |
| F11 | Claude | "near 140 min" for #316 cannot fail | VALID | — | "After the merge": a range of 120 to 200 for `activeMin`, `pausedMin` 200 or more, above 300 means the pause still counts |
| F12 | Claude | The docs should say which text is not scanned | VALID | — | Decision: `docs/ab-test.md` says it (step 14 covers the leak rule) |
| F13 | Codex | How to verify misses `changelog-validate.mjs` | VALID | `changelog.d/AGENTS.md`: it must print `PASS`; the script exists in `.claude/scripts/` | How to verify |
| F14 | Codex | "rescan and side-a start no process" is wrong: they run `git` | VALID | `otherWorktrees()` and `diffStat()` call `git` through `defaultRun` | Hard rules line |

Findings only one validator found: F2, F7–F12 (Claude); F3, F4, F5, F13, F14 (Codex). Both found F1 and F6.

## Validation response

Applied: F1–F14. Rejected: none. Raised before: 0. Owner decisions needed: none.

## Final edits check

`diff -u .plans/.validations/20261218-114831-ab-measurement-fixes-pre-round-4.md` against the plan, then searches for old wording (`sum of the active minutes of the windows`, `to − from`, `every B run of the ticket that has one`, `with a log.jsonl`, `union of the windows`). Problems found and fixed in this check (no validator read these fixes):
- Decisions, planning cost: the sentence "`activeMin` = the sum of the active minutes of the windows" contradicted the new interval rule → removed; the interval sentence holds the rule.
- Hard rules, "Never stop processes by name": corrected with F14.
- Tests, Unit tests: added `mergeWindows()` and the anonymous-key `windowUsage()` lines, so the new helpers have unit cases.
- Wiring & registration: added `mergeWindows()`.
Citations: `windowUsage()`, `summaryOf()`/`sumOf()`, `summaryTable()`, `leakScan()` (the `pattern` field) and `.claude/scripts/changelog-validate.mjs` were opened again. Cross-references: steps 1–15 did not move; every `step <n>` still points at the right step. Unresolved problems: none.

Lane after the edits: `full (R1 size: 13 files, limit 4)` (unchanged).
