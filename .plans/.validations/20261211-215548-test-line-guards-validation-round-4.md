# Validation round 4: 20261211-215548-test-line-guards.md

- Claude: ON (APPROVE WITH CHANGES, no blocking) — `20261211-215548-test-line-guards-validation-claude-4.md`
- Codex: ON (NEEDS REWORK, 3 blocking) — `20261211-215548-test-line-guards-validation-codex-4.md`
- Regressions from round 3 edits: none found in the diff of pre-round-3 → pre-round-4 (the Claude report checked the swap of Steps 11 and 12, `CORE_SELFTESTS`, the `env` and path rules against the source).

## Findings

| ID | Validator | Kind | Finding | Verdict | Action |
| --- | --- | --- | --- | --- | --- |
| I1 | Codex | Blocking | A shorter non-test prefix (`npm run`) passes a test command (`npm run test`) | VALID | The non-test pass holds only when no longer test prefix matches; Decisions (order, "What passes"), Step 2, test. |
| I2 | Codex + Claude | Blocking (Codex) / Should fix (Claude) | Project test commands behind a wrapper pass (`timeout 60 make check-all`) | VALID | Project prefixes are matched again after the wrapper skip; Decisions, Step 2, test. |
| I3 | Codex | Blocking | Self-test exemption after `cd` or from a sub-folder | VALID | Same root and no-`cd` rule as the line script; absolute form passes; Decisions, Step 2, tests. |
| I4 | Claude | Should fix | The `cwd` = `<root>/src` test fails open (no root) | VALID | The case sets `CLAUDE_PROJECT_DIR`. |
| I5 | Claude | Should fix | Two forms of the implement long-wait line | VALID | One form `sandbox: <file> — test line wait` in Decisions and Step 9. |
| I6 | Claude | Should fix | Plan wording "while the owner question is open" in a doc | VALID | Step 12 states the current state; the note about answer B stays in the plan only. |
| I7 | Claude | Should fix | `env -u NAME`, `env -C dir`, `env -S` | VALID | Decisions and tests. |
| I8 | Claude | Should fix | `CHECK_SLOT_DIR` not covered | VALID | Decision: not supported for Codex (a test hook); the run goes outside the line. |
| I9 | Claude | Should fix | Validator rule in a project with no test row | VALID | Step 7 applies the rule only with a test row. |
| I10 | Claude | Should fix | `CORE_SELFTESTS` bullet in the wrong test list | VALID | Moved to the root test list. |
| I11 | Codex | Non-blocking | Keep the post-upgrade checks | VALID (already covered) | Harness constraints and Step 16 keep them. |

Found by one validator only: I1, I3 (Codex); I4–I10 (Claude). Both: I2.

## Validation response

All three Codex blocking findings are applied. No new owner question. The open owner question "The read-only Codex reviews stay outside the line" stays open.

## Final edits check

Read each hunk of `diff -u pre-round-4 plan`. Step references unchanged (no step added or removed). Propagation: the overlap and wrapper rules reach "The order of the checks per segment", "What counts as a test command", "What passes", Step 2 and Tests; the long-wait line form is the same in Decisions and Step 9 (d); `CHECK_SLOT_DIR` is a Decision only (no step writes it). Fix made in this check: "The order of the checks per segment" item 4 now names the second project prefix match and the overlap rule (Decisions). Unresolved problems: none.
