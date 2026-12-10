# Validation round 1: 20261210-102246-big-file-read-rule.md

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round)

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude (blocking) | Step 8 breaks the regex of `test/compact-hooks.test.mjs:104` (`[^)]*the compact-hooks row\)`) | VALID | The new row name goes before "the compact-hooks row", so the regex still matches; noted in Breaking changes and Affected files |
| X-B1 | Codex (blocking) | Fail-open decision says a log write error allows the read; Step 2 expects a refusal | VALID | Decision reworded: an error before the decision allows; a log error is ignored and the decision stands; Step 1 puts the log write in its own inner try; Step 2 tests both |
| X-B2 | Codex (blocking) | `map` read-modify-write can lose a concurrent report write | PARTIALLY VALID | Same one-writer rule as the existing `timeline`/`finish` commands (`run-report.mjs` header: "Only one writer at a time"); the model in one session calls it. Recorded as a decision; no lock (outside scope) |
| X-B3 / C-edge | Codex (blocking), Claude | Map regex `\S+` rejects paths with spaces | VALID | Regex `^- (.+) \((\d+) lines\): \S.*$`; tests with a path with a space in Steps 2 and 4 |
| C-N1 | Claude | `start_session` can run with the fake `claude` of `chainSetup()` (`test/bootstrap-project.test.mjs`, test "compaction window: …") | VALID | Text-only check replaced by a `chainSetup()` test; `test/bootstrap-project.test.mjs` added to Affected files |
| C-N2 | Claude | Run-report Commands row (`render.mjs`), checklist row and contracts callers sentence name only four commands | VALID | Step 8 updates the row and checklist; Step 10 updates `ROWS` of `test/run-report.test.mjs`; Step 9 already covers the callers sentence |
| C-N3 | Claude | `relFile` relative to `cwd` breaks for a session in a subfolder | VALID | Relative to `topLevel()` (copy of `compact-hooks.mjs`); test with `cwd` in `src/` |
| C-N4 | Claude | `main(argv, stdinText, env)` silently deviates from `run(argv, {…})` of `compact-hooks.mjs` | VALID | `run(argv, { input, env, cwd })` → `{ code, stderr }`; deviation listed |
| C-N5 | Claude | Log error must not remove the refusal | VALID | Same fix as X-B1 |
| C-N6 | Claude | Whole read of a huge non-text file can hit the hook timeout | VALID | Skip files over 20 MB (`MAX_BYTES`) |
| C-N7 / X-SF1 | Claude, Codex | "Under 4,096 bytes" is a pipe rule; 1,000 characters can be over 3,000 bytes | VALID | Byte bound of 2,000 bytes on the whole line, `file` cut from the start; multibyte test |
| C-N8 | Claude | Refusals count as failed calls in `run-usage.mjs` | VALID | Open-points line in Step 13 |
| C-edge | Claude | Only `offset` with few lines left; `limit` as a string or float; missing report; subfolder `cwd` | VALID | Range rule by effective lines (decision); `num()`; Step 2 cases |
| X-N2 | Codex | Real Claude Code behavior stays unverified | Already covered | Step 13 Open points |

Found only by Claude: C-B1, C-N1 to C-N8. Found only by Codex: X-B1, X-B2. Found by both: the path-with-space edge, the byte bound.

## Validation response

Accepted and applied: C-B1, X-B1, X-B3, C-N1 to C-N8, the edge cases. Partially accepted: X-B2 (recorded as a decision under the existing one-writer rule of `run-report.mjs`). Rejected: none.
