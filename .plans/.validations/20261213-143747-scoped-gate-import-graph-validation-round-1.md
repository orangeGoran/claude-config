# Validation round 1: 20261213-143747-scoped-gate-import-graph

- Claude: ON (APPROVE WITH CHANGES) — `.plans/.validations/20261213-143747-scoped-gate-import-graph-validation-claude-1.md`
- Codex: ON (NEEDS REWORK) — `.plans/.validations/20261213-143747-scoped-gate-import-graph-validation-codex-1.md`
- Regressions: 0 (first round of the run)
- Raised before: 0

## Findings

| ID | Validator | Finding | Verdict | Action |
| --- | --- | --- | --- | --- |
| F1 | Claude (blocking) | The `..` rule checks the normalized candidate, so it never fires; `'..'` in `dashboard-helpers.mjs:43` links all of `apps/dashboard` | VALID | Folder link needs a `/` in the text and a raw last part that is not `.`/`..`; unit case moved two folders down; real-repo negative case for `dashboard-helpers.mjs` |
| F2 | Claude + Codex (blocking) | Second "too many tests" self-test case (`suite-mark.selftest.mjs:1103`) not handled | VALID (checked: the case expects `too many tests: 4 of 7`) | Step 4 replaces it with an exit 0 case |
| F3 | Claude + Codex (blocking) | The new negative assert with the literal text makes the Step 8 grep match | VALID | Assert with `/too many/`; no literal text in the self-test |
| F4 | Codex (blocking) | A graph hit suppresses the name key for tests the graph cannot read (non-JS tests, run-time paths) | PARTIALLY VALID | Name key always added over non-JS/TS test files; for JS/TS tests the owner asked for the graph, not the name match (decision 1A), so the residual risk is written down (implement folder rule, plan 1 branch runner) |
| F5 | Claude + Codex | Skill text leaves out `_test.`, `-test.`, `-spec.` names | VALID (`TEST_FILE_RE`, `suite-mark.mjs:76`) | Step 6 and the decision use the full rule |
| F6 | Claude | Trailing `/` kept by normalize breaks the folder test | VALID | Trailing `/` removed from candidates |
| F7 | Claude | The commas case cannot fail (`'src'` links the `src/` folder; name key also lists it) | VALID | Bare words link no folder; graph-mechanics cases assert on `importGraph()` directly |
| F8 | Claude | Root-folder words (`'skills'`, `'templates'`) over-match | VALID | Same fix as F7; case "Bare words link no folder" |
| F9 | Claude | "never runs fewer" is not true | VALID | Decision text rewritten with the residual risk |
| F10 | Claude | Wrong path `test/dashboard-page-helpers.mjs` | VALID | `apps/dashboard/test/dashboard-page-helpers.mjs` |
| F11 | Claude | `suite-mark.mjs` goes over 800 lines | PARTIALLY VALID | The 800-line rule is in `apps/dashboard/AGENTS.md` only; decision added (one file, copied as is) |
| F12 | Claude | Read errors and folder scan speed | VALID | try/catch per read; folder Map built once |
| F13 | Claude | Deleted-file case exists (`:912-918`); add exact alias key | VALID | Bullet points at the existing case; exact key added |
| F14 | Claude | `sprint-issue.mjs` case does not prove the folder rule (reached through `features/index.mjs`) | VALID | Assert the direct importer set of `importGraph()` |
| F15 | Codex | Comment removal must respect strings | VALID | String-aware scan; case with `//` and `/*` in a value |
| F16 | Codex | Changelog validator not in the root Commands table | INVALID | `.claude/settings.json` allows `Bash(node .claude/scripts/changelog-validate.mjs*)`; `changelog.d/AGENTS.md` names the command; plan 2 uses the same check |
| F17 | self (during fixes) | `tests/test_orders.py` is not a test file by `TEST_FILE_RE` | VALID | `tests/orders_test.py` |

Only Claude found F1, F6–F14; only Codex found F4, F15, F16.

## Validation response

Accepted: F1–F3, F5–F15, F17 (F4 and F11 partly). Rejected: F16 with the allow rule evidence. No owner question: F4 keeps the owner's decision 1A (graph, not the name match) and adds the non-JS fallback as a safe engineering choice.
