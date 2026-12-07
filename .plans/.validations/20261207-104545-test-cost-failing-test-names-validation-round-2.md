# Validation round 2: 20261207-104545-test-cost-failing-test-names

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `-validation-claude-2.md`
- Codex: ON — NEEDS REWORK — `-validation-codex-2.md`
- Regressions from round 1 (diff `-pre-round-1.md` → `-pre-round-2.md`): none. Citations: the plan cites `scripts/test-cost.mjs` by symbol (`main()`, `parseArgs()`, the `process.exitCode` line), all still true. Cross-references: the steps were renumbered (3 ↔ 4 order, new step 10); the plan has no `step <n>` reference except `failLogText(files)` (step 5) and "the list of step 4", both correct. Propagation: `kind`, `wx`, `failLogText` and `bootstrap.json` reach Decisions, Contracts, Affected files, Steps and Tests. The Claude validator confirmed the round-1 fixes against a live Node v24 run.

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude only | The failed-write test makes the `folder()` folder read-only and restores it in `t.after`; `t.after` hooks run first in, first out, so `rmSync` of `folder()` runs first and throws `ENOTEMPTY` | VALID | Tests: an empty `<dir>/ro` subfolder is read-only, restore in `try/finally` in the test body |
| X-B1 | Codex only | The TODO check `/(?<!\\) # TODO\b/` misses a TODO after a literal backslash (`\\ # TODO`) | VALID | Step 1: one left-to-right scan where `\` skips the next character (backslash parity); unit case for `a\\ # TODO later` and `b \# TODO` |
| X-B2 / C-S1 | Codex, Claude | `--fail-log` checks only that the parent exists, not that it is a folder; a file parent fails with ENOTDIR after the whole run | VALID | Step 3: `statSync(dir).isDirectory()`; bad-arguments case `<an existing file>/x.log` |
| C-S2 | Claude only | The YAML skip must end only at a `...` line with the same indent | VALID | Step 1; unit case with deeper `---` / `...` |
| C-S3 | Claude only | `parseFailures` should accept `undefined` (`String(tap ?? '')`, as `lastNumber()`) | VALID | Step 1; unit case |
| C-S4 | Claude only | Say whether `---` and `...` are part of `text` | VALID | Step 1: not included; unit case |
| X-N1 | Codex only | The no-home-path claim is too wide: the raw failure text in the log can hold stack paths | VALID | Decisions bullet and Hard rules line narrowed to the table, the JSON rows and the log headings; step 7 documents it in the header comment |
| X-N2 | Codex only | The Node v24 TAP claims are not verified by a live run | RAISED BEFORE (round 1, X-N2) | No change: the Claude validator verified them with live runs in rounds 1 and 2; the end-to-end tests run the real script |

## Validation response

All 3 blocking findings are VALID and applied. All 4 Claude suggestions and Codex X-N1 are applied. X-N2 was raised before with no new evidence. No finding needs an owner decision.

Findings only one validator raised: Codex alone found X-B1 (backslash parity) and X-N1 (raw paths in the log). Claude alone found C-B1 (cleanup order of the read-only test) and C-S2 to C-S4. Both found the file-parent check.

## Final edits check

Diff `-pre-round-2.md` → plan, read hunk by hunk:

- Step 1 YAML skip, directive scan, `text` bounds and the `null`/`undefined` input: each matches its finding. The scan rule gives the right result for both parity cases in the unit test (`a\\ # TODO later`: the first `\` skips the second, then ` #` starts a TODO directive; `b \# TODO`: `\` skips `#`, no directive).
- Step 3 folder check: `statSync` is already imported in `scripts/test-cost.mjs` (`import { appendFileSync, existsSync, readdirSync, realpathSync, statSync } from 'node:fs'`).
- Tests: the read-only case now uses a subfolder and `try/finally`; the bad-arguments list has the file-parent case.
- Privacy: the narrowed claim is in Decisions, Hard rules and step 7.
- No step was renumbered, and no `:line` citation was added.

Problems found: none. Fixes made in this check: none. Unresolved problems: none.

## Status

READY (round 2 edits self-checked)
