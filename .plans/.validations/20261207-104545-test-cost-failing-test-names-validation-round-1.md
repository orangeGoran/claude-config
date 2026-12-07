# Validation round 1: 20261207-104545-test-cost-failing-test-names

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `-validation-claude-1.md`
- Codex: ON — NEEDS REWORK — `-validation-codex-1.md`
- Regressions from the previous round: none (first round of the run).

## Findings

| # | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| C-B1 | Claude | The `--fail-log` test expects `Expected values to be strictly equal`, but the `FAIL` fixture uses loose `node:assert` `assert.equal(1, 2)` (test/test-cost.test.mjs `FAIL`), so the text is `1 == 2` | VALID | Tests: the log test expects an `error:` line and `1 == 2` |
| C-B2 | Claude | Names print only when `fail > 0`; timeouts and cancelled tests count under `# cancelled`, suite hook failures are not counted, so those rows show no names | VALID | Step 1 maps `failureType` to `kind`; step 6 prints when `failures.length > 0`, with `[kind]`; Context states the Node v24 facts; new unit and timeout end-to-end tests; decision bullet |
| C-B3 / X-B2 | Claude, Codex | A write error sets exit 2 after `stopLoad()`, but `main()` then sets 0 or 1 (`process.exitCode = sorted.every(...)`) | VALID | Step 5 writes after that line, and exit 2 wins; read-only folder test |
| X-B1 | Codex only | `--fail-log` can overwrite an existing file, also a test file of the same run | VALID | Step 3 refuses an existing path (exit 2 before the run), step 5 writes with flag `wx`; decision bullet; bad-argument tests check the file stays the same |
| X-B3 | Codex only | The log says `no failing tests` when a failed file has no parsable names | VALID | Step 5: one `<file>: <why> (no test names …)` block per such row; `no failing tests` only when every row is ok; new pure `failLogText()` with a unit test |
| C-S1 | Claude only | Skip the lines inside YAML blocks (error text with TAP lines makes false entries) | VALID | Step 1; unit case with `not ok 9 - fake` in an error block |
| C-S2 | Claude only | Unescape the `# Subtest:` names and `\n`, `\t`, `\r` | VALID | Step 1 `unescape` |
| C-S3 | Claude only | TODO regex `/(?<!\\) # TODO\b/`; SKIP check not needed | VALID | Step 1 |
| C-S4 | Claude only | The unit test asks for a `\#` name but lists two entries with no `#` | VALID | Unit test: three entries, `a # b` added |
| C-S5 | Claude only | A crashed file is reported under its absolute path (not verified) | PARTIALLY VALID | Step 1 maps an own name that is an absolute path through `short()`; the crash end-to-end case checks no `/` before the file name |
| C-S6 | Claude only | Remove a `file://` prefix from `location` | VALID | Step 1, unit case |
| C-S7 | Claude only | Step 4 (`failLog`) must come before step 3 (uses it) | VALID | Steps reordered: `parseArgs()` is step 3, `main()` step 4 |
| C-S8 | Claude only | Doc comment: the list length can differ from `# fail` | VALID | Step 1 |
| X-N1 | Codex only | `.claude/bootstrap.json` `stack.extraCommands` holds the same options note (line 152) | VALID | New step 10 (owner, by hand) and Affected files: `.claude/` is protected in a headless run |
| X-N2 | Codex only | The TAP shape was not verified by a live run | PARTIALLY VALID | Claude verified it with a real Node v24 run; Context states the facts; the end-to-end tests run the real script |
| X-E3 | Codex only | A signal while the log is prepared | VALID | Step 5: the log is written only after the exit-code line; `main()` returns earlier on a signal, so no log |

## Validation response

All 5 blocking findings are VALID and applied to the plan. All 8 Claude suggestions are applied (C-S5 as a mapping plus a test, because it is not verified). Both Codex non-blocking items are applied (X-N1 as an owner-by-hand step). No finding needs an owner decision: the new choices (`wx` new-file-only, `kind` labels, `failLogText`) are safe engineering choices and are recorded under "Decisions taken for the owner" in the plan.

Findings only one validator raised: Codex alone found X-B1 (overwrite), X-B3 (false "no failing tests") and X-N1 (bootstrap.json). Claude alone found C-B1 (wrong error text), C-B2 (timeouts and hooks hidden) and all the TAP-parsing suggestions.
