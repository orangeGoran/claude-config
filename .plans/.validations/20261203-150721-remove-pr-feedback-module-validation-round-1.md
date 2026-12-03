# Validation round 1: 20261203-150721-remove-pr-feedback-module

- Claude: ON (`-validation-claude-1.md`, APPROVE WITH CHANGES)
- Codex: ON (`-validation-codex-1.md`, NEEDS REWORK)
- Regressions from the previous round: none (first round of this run)

## Findings

| ID | Validator | Finding | Verdict | Evidence | Plan change |
| --- | --- | --- | --- | --- | --- |
| F1 | Codex (blocking) | A dangling symlink at the retired path is left out by `plan()` (`existsSync()`), so the symlink check never sees it | VALID | `render.mjs` `plan()` orphan branch uses `existsSync(abs)`; `symlinkedPath()` uses `lstatSync()` and sees a dangling link | D3 rewritten; step 15 checks every `RETIRED_MODULES` path with `symlinkedPath()` before the "nothing to upgrade" check; new test "a dangling symlink at the retired path stops the run" |
| F2 | Codex (blocking) | A retired key stays when its file is gone and the hash is current: the run ends "nothing to upgrade" | VALID | `upgrade-run.mjs` `upgradeInWorktree()` early exit `!todo.length && ctx.saved === hash`; the key drop is in `--apply` | D4 covers the key; step 15 `retiredKey` in the early-exit check; step 16 `paramsWrites ||= retiredKey`; new test "a retired key alone is upgrade work" |
| F3 | Codex (blocking) + Claude (blocking 2) | The new owner-answer plan line needs a commit and push, but an answer-only turn skips both; the old add-once and no-plan fallback are lost | VALID | `AGENTS.md.tmpl` follow-up rule: "A turn that only answers skips the tests, the lint, the browser test, the commit and the push"; pr-feedback Step 3 item 3b | D7 extended; step 7 adds the "not an answer-only turn" sentence, add-once and the no-plan fallback; the follow-up rule test asserts them |
| F4 | Claude (blocking 1) | The key-drop tests cannot fail: `setup()`'s `--apply new` already drops the key | VALID | `test/bootstrap-upgrade-run.test.mjs` `setup()` runs `render.mjs . --apply new`; step 5 drops the key there | New helper `retire(t)` writes the key back and asserts it is pushed; the render test writes the key back after the first render |
| F5 | Codex (should) | The `grep` checks exit 1 on success | PARTIALLY VALID | `grep` exits 1 on no match, 2 on error | How to verify explains the expected result and names the unit test as the automatic check |
| F6 | Codex + Claude (should) | Fleet parent item d still names `/pr-feedback` | VALID | `.plans/20261124-123512-bootstrap-fleet-upgrade-parent.md` item d "(upgrade chat or `/pr-feedback`)" | Step 22 and Affected files cover item d |
| F7 | Codex (should) | "All 6 projects have the key" is not proven by repo files | PARTIALLY VALID | Checked on 2026-12-03 in each registered project's `.claude/bootstrap.json` (private paths) | Context records the check |
| F8 | Claude (should) | `SKILL.md` Step 3a and `checklist.md` "ask, never delete" contradict D5 | VALID | `skills/bootstrap-project/SKILL.md` Step 3a; `references/checklist.md` "A removed file names the module that is off; ask, never delete." | Step 18 scopes both to a module that is off |
| F9 | Claude (should) | The D6 Codex line points to a chat rebuild, which `reporting-rules-after-pr.md` forbids | VALID | `templates/partials/reporting-rules-after-pr.md`: a chat follow-up "does not rebuild the sheet" | D6 changed: the line is `⏭ Codex: skipped (<reason>).` with no hint; step 10 and the sheet test follow |
| F10 | Claude (should) | `contracts.md` `task.json` row should say retired rows are left out | VALID | `contracts.md` "Upgrade task and decisions", `task.json` bullet | Step 19 and Affected files |
| F11 | Claude (should) | The hash test passes today when it compares `true` with a missing key | VALID | `moduleOn()`: missing = on, so `true` and missing render the same today | Test compares `false` with missing |
| F12 | Claude (should) | "The old `checkParams()` refuses the key" is wrong | VALID | `MODULES` has `pr-feedback` today | The test now imports `RETIRED_MODULES` and asserts `MODULES` lacks the name; the fail-without-change sentence is fixed |
| F13 | Claude (should) | Roadmap says "Eight plans" | VALID | `docs/roadmap.md` hands-off line | Step 22: "Nine plans, all done" and plan 9 named |
| F14 | Claude (should) | Record that the owner confirmed the parent moves to done | VALID | Owner, 2026-12-03: "If something was completed move to done" | D9 |
| F15 | Claude (should) | Step 15 is too big | VALID | Step 15 held about 8 edits | Split into steps 15, 16 and 17; later steps renumbered to 23; cross-references updated |
| F16 | Claude (should) | A waiting `collect.json` with a `modules/pr-feedback/` path now fails the whole collect run | VALID (no code change) | `collect-run.mjs` throws on a path that `okRel()` refuses | D8 records that this is wanted |

Found by only one validator: F1, F2, F5, F7 (Codex); F4, F8–F16 (Claude). Found by both: F3, F6.

## Validation response

Accepted and applied: F1–F4 (blocking), F6, F8–F16. Partially accepted: F5, F7 (wording only). Rejected: none. No owner decision needed.

## Final edits check

Not run: round 1 had accepted blocking fixes, so round 2 runs and its step a checks these edits.
