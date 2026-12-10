# Validation round 1: 20261210-102505-compaction-defects

- Claude (plan-validator): ON — APPROVE WITH CHANGES — `20261210-102505-compaction-defects-validation-claude-1.md`
- Codex: ON — NEEDS REWORK — `20261210-102505-compaction-defects-validation-codex-1.md`
- Regressions (step a): none (round 1)

## Findings

| # | Raised by | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | Client repo name in the plan (Context, Defect 4) | VALID | Replaced with "the web repo" |
| F2 | Claude + Codex (blocking) | `cuts_before` read unset under `set -u` | VALID (`start_session()` declares `cuts_before` with no value) | Step 8: `cuts_before=""`; Tests: chain tests prove the first launch |
| F3 | Claude + Codex (blocking) | `grep -vxF -f` with a missing copy file exits 2 and prints nothing | VALID | Step 7: missing copy → `/dev/null` |
| F4 | Codex (blocking) | Set compare drops a new line with the same text as an old one | VALID | Step 7: `awk` multiset compare with `FILENAME == ARGV[1]`; Tests (e), (f) |
| F5 | Claude + Codex (blocking) | `bash -n` in How to verify has no allow rule | VALID | Dropped; the existing parse test covers it, added to the name pattern |
| F6 | Codex (blocking) | `sheet` limits `--out` to two folders; `/decision-sheet` accepts any `--out` | VALID | No folder limit; new decision bullet; tests use another folder |
| F7 | Claude | Existing tests assert the old sentence (`applies the policy first`) and "no hooks when the window is off" | VALID | Tests section names both asserts and their new form; pattern updated |
| F8 | Claude | Defect 4: the launcher never writes cut lines; the model appended lines 101–116 with Edit | VALID | Context corrected; the fix stays the same |
| F9 | Claude | Freshness check reads only `## Timeline`; an Edit-appended start line is missed | PARTIALLY VALID | Step 6: both lines only via `run-report.mjs` (so both are in `## Timeline`) |
| F10 | Claude | Example step 3: a failed sheet check sets BLOCKED, it does not rebuild | VALID | Example corrected |
| F11 | Claude | A leftover `<out>.tmp` needs a Read before Write | VALID | Step 5 text |
| F12 | Claude | `sheet` refusal tests pass without the fix (unknown command exits 2) | VALID | Tests assert the stderr reason |
| F13 | Claude | Guard runs `checkReport()` git calls on every edit | VALID | Step 3: path compare first |
| F14 | Claude | `String.replace` with `$&` in `new_string` | VALID | Step 2: `indexOf`/`slice`, `split`/`join` |
| F15 | Claude | Deny reason should say "read the report again" | VALID | Step 3 text |
| F16 | Claude | contracts.md has no "Edit list"; `--report` rule changes | VALID | Step 10 wording |
| F17 | Claude | "21 entries for 16 compactions" has no source | VALID | Goal names the owner's count from #117 |
| F18 | Codex | Rename then Timeline write: a partial success | VALID | Step 4: distinct exit message; Step 5: the caller writes the line; new test |
| F19 | Codex | The real guard check is not in the Open points | VALID | Step 12 Open point added |
| F20 | Claude + Codex | `agent_id` in subagent hook input not verified live | VALID as a known limit | Already an Open point; no plan change |

Only Codex found F4, F6, F18, F19. Only Claude found F1, F7–F17.

## Validation response

Applied F1–F19 to the plan. F20 stays as the live check in step 12. No owner decision needed.
