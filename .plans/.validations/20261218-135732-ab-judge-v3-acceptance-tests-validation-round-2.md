# Validation round 2: 20261218-135732-ab-judge-v3-acceptance-tests.md

- Claude: ON (APPROVE WITH CHANGES, 3 blocking, 6 should-fix) — `-validation-claude-2.md`
- Codex: ON (NEEDS REWORK, 4 blocking, 1 should-fix) — `-validation-codex-2.md`
- Regressions of round 1 edits: 1 — the round 1 crash cleanup (remove every `ab-v3-*.test.mjs` first) contradicted the round 1 collision check (Claude B3, Codex X1). Fixed forward with a manifest of installed files; no rollback needed.

## Findings

| # | Validator | Finding | Verdict | Plan change |
| --- | --- | --- | --- | --- |
| B3 / X1 | both (blocking) | Prefix cleanup before the collision check deletes files and makes the check unable to fire (REGRESSION of round 1) | VALID | Manifest `.ab-v3-installed-<engine>.json` with hashes; only harness-owned files removed; collision checked after the leftover cleanup, nothing removed on a collision |
| X2 | Codex only (blocking) | Writer `folder` not checked for `..`, absolute paths or symlink escapes | VALID | Normalized relative path, real-path containment for base, stage and copy writes; tests |
| B2 / X3 | both (blocking) | Name-guess check reads only the error line; a missing static import has `test failed` and the name only in comments; `Cannot find module` gives an absolute copy path | VALID | Reads comment lines, applies to every kept test of a file that fails to load, turns copy paths into repo paths; test with the real TAP fixture shape |
| X4 | Codex only (blocking) | `# SKIP` / `# TODO` tests count as passes | VALID | Never a pass: dropped on merge (`skipped on merge`), a fail on a result; TAP fixture tests |
| B1 | Claude only (blocking) | Writer and triage get no deny rule and no leak needle for the other worktrees | VALID | `otherWorktrees(repo)` into `claudeArgs()` `others` and `leakNeedles()` `others`, both engines; tests |
| XS1 | Codex only | Triage of a `<load>` item gets only `test failed` | VALID | `failures.json` holds the first 20 comment lines |
| BS1 | Claude only | Model options not wired into judge3 | VALID | `--model`, `--codex-model`, `--codex-effort` passed through `judge3()` to writers and triages |
| BS2 | Claude only | Source of `plan.md` not named | VALID | `runs/b-<defaultJudgeRun>/plan.md` (`b-2` for #311) |
| BS3 | Claude only | `v3TestsExist()` misses `.try-<k>` folders | VALID | True when `judge/v3/` exists |
| BS4 | Claude only | `unjudged` only per suite, rule reads one count | VALID | Top-level `quality3.unjudged` |
| BS5 | Claude only | Docs: subset rerun makes results stale; remaining bias | VALID | New decision "Bias that stays"; docs step names both |
| BS6 | Claude only | Leftover removal should touch only its own engine | VALID | Manifest per engine |
| BE | Claude only | Edge cases: changing test names, a folder with no `test/` in base, two subset calls | PARTIALLY VALID | The folder rule already requires the folder to exist in base; two subset calls are covered by `keptId` / `v3 stale`; changing test names count as missing kept names (fails), which the kept-set decision already states. No further change. |

Findings only one validator found: Codex X2, X4, XS1; Claude B1, BS1 to BS6.

## Validation response

All blocking findings of both validators were applied. No finding needed an owner decision. Lane: full (R1 size: 26 files, limit 4), unchanged.

## Final edits check

- Ran `diff -u` of `-pre-round-2.md` against the plan and read each hunk; ran the 3 checks (citations, step cross-references, propagation).
- Fix made by the check: Breaking changes still said the refusal fires when `judge/v3/<engine>/tests/` exists; changed to `judge/v3/` exists (`v3TestsExist()`), matching the decision, Contracts and step 4a.
- Step references: step 4a is named in the Tests section ("steps 2, 3, 4, 4a, 10, 13 and 14"), unchanged numbering.
- Unresolved problems: none.
