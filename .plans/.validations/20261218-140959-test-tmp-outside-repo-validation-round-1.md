# Validation round 1 — 20261218-140959-test-tmp-outside-repo

- Claude (plan-validator): ON — APPROVE WITH CHANGES (`-validation-claude-1.md`)
- Codex (validate-plan): ON — NEEDS REWORK (`-validation-codex-1.md`)
- Regressions from the previous round: none (first round of this run)

## Findings

| ID | Validator | Finding | Verdict | Evidence | Action |
| --- | --- | --- | --- | --- | --- |
| X1 | Codex (blocking), Claude (concern 6) | Steps 8–9 edit `.codex/`, which a Codex implement step must not change | VALID | `.claude/scripts/codex-step.mjs` `PROTECTED = ['.claude', '.vscode', '.codex']`; `.codex/skills/pipeline-implement/SKILL.md:47` | The run changes only the templates; the `.codex/` copies come with `/bootstrap-project --upgrade` (new section "After the merge (owner, by hand)"), as `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md` does. The `git diff --no-index` verify lines are gone. |
| X2 | Codex (blocking), Claude (concern 3) | The new sentence does not make the temp folder an allowed write, and "a test file refuses" is false for other projects | PARTIALLY VALID | `.codex/skills/pipeline-test/SKILL.md:52`; the template is rendered for every project | New generic sentence: the test rows' temp folder writes are allowed; never set TMPDIR to a folder in the worktree. A new sentence, not a third exception, so the exception counts and their assertions stay (`test/bootstrap-project-codex-steps.test.mjs:348-351`). Step 10 substring changed. |
| X3 | Codex (blocking), Claude (concern 4) | A refused `before()` leaves `home` unset; `after()` then throws a TypeError | VALID | `watcher-helpers.mjs:245-251` (`path.join(home, …)`); `stopServer(undefined)` returns at `teardown.mjs:71` | Step 3: `after()` guards the relay part with `if (home)`; Harness constraints say how it is checked. |
| X4 | Codex (blocking) | No test of the lock wait and of `ran: false` in the settle text | VALID | plan steps 3–4 changed logic with only a ran-true test | New `holdLock()` helper; cases in `watcher-tick.test.mjs` (second server, ran false) and `conductor-conductor-restarts.test.mjs` (p2, ran false). A "first false, then true" case is covered by the takeover tests of `watcher-fleet.test.mjs` (Harness constraints). |
| X5 | Codex, Claude (concern 7) | The #322-chain test leaves its `testTmpDir('fake-')` folder | VALID | plan Tests | Step 2 and the test text: the `finally` removes both folders. |
| X6 | Claude (concern 1) | `bootstrap-upgrade-run.test.mjs:1015-1022` runs a CommonJS `check.js` from a temp folder | VALID | the file, lines 1015–1022 | Step 5 names that case; Context names it. |
| X7 | Claude (concern 2) | `test/test-cost.test.mjs:426` failed from the same TMPDIR with another cause | VALID | log lines 12501–12506 | Context names it; no change of that file (the template fix removes the trigger). |
| X8 | Claude (concern 5) | `restartMain()` still asks one tick with no lock check | VALID | `watcher-helpers.mjs` `restartMain()`; `conductor-helpers.mjs:277-282` | Steps 3–4: `restartMain()` uses `holdLock()`. |
| X9 | Claude (concern 7) | `settle()` needs a start value for `ran` | VALID | plan step 3 | Step 3: `let ran = null`. |
| X10 | Claude (concern 8) | Merge overlap with the partial-fallback plan | VALID | `.plans/20261218-140958-test-stage-base-failures-partial-fallback.md` steps on the same template and test | Context: a text conflict for `/merge-parent`, no Waits for line. |
| X11 | Claude (edge cases) | Root missing, root holds package.json, `.git` as a file | VALID | — | New unit cases. |
| X12 | Codex (concern) | Historical claims not verified (read-only) | INVALID | The Claude validator checked the cited log lines and confirmed them | No change. |
| X13 | Codex (edge case) | A system TMPDIR that is already set must stay | VALID | — | The sentence says "Keep the temp folder of your shell as it is". |

Found by one validator only: X6, X7, X8, X9, X10, X11 (Claude); X4, X13 (Codex).

## Validation response

Accepted fixes: X1–X11, X13. Rejected: X12 (the log claims are checked by the Claude validator against the run log). No owner decision needed. Round 2 runs (accepted blocking fixes).
