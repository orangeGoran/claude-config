**Validation round:** 2

## Plan validation: 20261212-004636-codex-step-protected-paths-move-review.md

**Verdict:** APPROVE WITH CHANGES

The round-1 edits are correct and consistent across Decisions, Steps, Affected files and Tests. No blocking issue. The F2 fix (a live re-export is fine) leaves two sibling texts that still say the opposite: the pipeline-implement skill that this plan already edits, and the parent plan's item 3.

### Round-1 edits checked

- Move gate (F1): Decision line 32, step 5 (line 98), step 7 (line 100) and the Tests (line 122) all use `git merge-base <base> HEAD`, then `git diff --find-renames --name-status <merge-base>`, `git diff --numstat <merge-base>` and `git ls-files --others --exclude-standard`. This matches the diff sources of skill-4-verify Step 0 (`skills/bootstrap-project/templates/core/dot-claude/skills/skill-4-verify/SKILL.md:39`) and validate-implementation Input (`.../validate-implementation/SKILL.md:14-22`). Before the commit, a moved file shows as a `D` line plus an untracked file. The gate counts a `D` line as a move, so it sees the move. The fixture base `develop` is real (`skills/bootstrap-project/references/bootstrap.example.json:53`, `test/bootstrap-project-helpers.mjs:233`). The allow rules `Bash(git merge-base*)`, `Bash(git diff*)` and `Bash(git ls-files*)` exist (`.claude/settings.json:8,12,13`), and the template render has `git merge-base*` (`skills/bootstrap-project/scripts/render.mjs`). No deny rule matches: `git *diff*--ou*` does not match `--find-renames`, `--name-status` or `--numstat`.
- Null root guard (F3): step 1 copies the fastLaneOf guard exactly (`lane-check.mjs:176`). The new unit case is at line 115. `answers.rules` as a number or a list also gives `undefined` through `?.`, so `[]`, which is safe.
- Bad JSON → exit 2: the error goes through the catch of `main` (`codex-step.mjs:376-378`) and prints `codex-step check: <file>: bad JSON (...)`. step 2 runs protectedPatterns before takeMark and before any write, so the report stays unchanged (Tests line 116 holds).
- No "Codex" in the non-Codex variant (F6): the decision (line 35) and step 5 match the assertions in `test/bootstrap-project-run-rules.test.mjs:411` and `:445`. The step 6 edit sits inside the `### Test review on Codex` subsection, which line 411 excludes, so the assertion stays green.
- Step 4 split (F9): the "verify step refuses it" wording matches skill-4-verify Step 2.5 item 5 (`SKILL.md:196`). The anchor line ``Never edit a file under `.claude/`, `.vscode/` or `.codex/`.`` exists in all three skills (`pipeline-implement/SKILL.md:44`, `pipeline-test/SKILL.md:39`, `test-review/SKILL.md:25`).
- Step 5 anchors: `### When to stop` (`SKILL.md:76`) and `**Stop the loop**` (`SKILL.md:100`) exist. The row-1 lines are at `SKILL.md:227` and `:230`.
- Step 8 anchors: "Ignore renames, doc comments, formatting and docs." (`test-reviewer.md:33`) and the WEAK list of item 4 (`test-reviewer.md:36-43`) exist.
- Step 9: the shared row exists as quoted (`skills/bootstrap-project/references/contracts.md:227`), and the new text keeps the `rules.extraAllow[]` part. The docs sentence exists (`docs/plans-dashboard.md:200`). The roadmap anchor "plan 8b (…) is built" exists (`docs/roadmap.md:38`).
- Wiring: lane-check.mjs and codex-step.mjs are both core rows (`references/checklist.md:23,26`). lane-check.mjs runs its main only when it is the entry script (`lane-check.mjs:479`), so the import has no side effect. Its own imports are Node built-ins only (`lane-check.mjs:29-36`). The launcher runs `$REPO/.claude/scripts/codex-step.mjs` (`auto-pipeline.sh:969,999`), and `test/codex-step-script.test.mjs:15-19` runs the selftest in a fully rendered repo, so `./lane-check.mjs` resolves in both. `.claude/bootstrap.json` is tracked (`git ls-files`), so a worktree has it.
- Selftest harness: `repoTest` (`codex-step.selftest.mjs:25-54`) lets a case write and commit `.claude/bootstrap.json` before `mark`. The current import line (`codex-step.selftest.mjs:8`) is where step 3 adds the globToRegExp import.
- How to verify: all five commands exist (`test/bootstrap-project-pipeline-skill.test.mjs`, `.claude/scripts/changelog-validate.mjs`). Each one has an allow rule (`Bash(node --test*)` at `.claude/settings.json:41`, `Bash(node .claude/scripts/changelog-validate.mjs*)` at `:49`), and no deny rule matches. Each one can fail on wrong work.
- No existing test pins the texts that the plan changes (I searched test/ and apps/dashboard/test for the old docs, contracts, test-reviewer and Step 2.5 sentences).

### Blocking issues

None.

### Non-blocking concerns

- [Consistency sweep / F2 follow-through] The pipeline-implement skill still says the opposite of the new decision. `skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-implement/SKILL.md:32` says: "A value that changes after load (`export let`) does not survive a copy or a re-export: export a getter function." Decision line 33 says that a live ES re-export keeps the binding, and the review texts will call it "no hit". The plan already edits this file (step 4) and names this list as the mirror source (line 63). Result: Codex implement rewrites valid re-exports into getters, and Codex review says re-exports are fine. Suggestion: in step 4, also change line 32 to "...does not survive a copy (a generated object, a spread, a `const` that reads it once): export a getter function. A live ES re-export (`export { x } from`) keeps the binding." Add `pipeline-implement` to the rendering assertion for `live ES re-export`.
- [Parent consistency] Parent item 3 still says "`export let` behind a copy or re-export" (`.plans/20261209-132913-codex-per-step-parent.md:21`). That disagrees with Decision line 33. The plan writes this item itself (Affected files line 81), so align the wording: "behind a copy (a live re-export is fine)".
- [Edge / gate scope] The gate does not see a move between two files that both already exist: code cut from `a.js` and pasted into an existing `b.js` gives no `R`, `D`, `A` or untracked line. The #112 splits made new files, so the gate covers the known case. Suggestion: one sentence in the move-gate decision that names this limit, or also count a changed file with 30 or more removed lines next to another changed file with 30 or more added lines.
- [Edge / stale base] The gate uses the local `@@BASE_BRANCH@@` ref. In a worktree created from `origin/<base>`, the local branch can be behind, so the merge base is older. The diff then holds `D` and `R` lines of other merged PRs, and the move check runs without need. This is the same pattern as Step 0 (`SKILL.md:39`), so it is not a new defect. A note is enough, or use `origin/@@BASE_BRANCH@@` when it exists.
- [Docs wording] test-reviewer.md item 1 will name "the move gate of skill-4-verify Step 1". The test-reviewer agent also runs outside a pipeline (from `/test-review`), where no gate ran. Suggestion: also say "or the diff shows a file deleted or renamed next to a new file", so the agent can judge it alone.

### Edge cases the plan should address

- A move from one existing file into another existing file (no new file, no delete). The gate misses it. Either name the limit or widen the gate.
- A `rules.protectedPaths` glob that the plan itself needs to edit. Claude's deny rules already block that path, so the behaviour stays the same. No change needed, but one line in the Contracts row would make it explicit.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified (except pipeline-implement:32, which contradicts the new re-export rule; non-blocking)
- [x] Breaking changes for changed symbols listed (consumer search done: isProtected only in codex-step.mjs:304 and selftest:8,226-231)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (not applicable: no endpoint; check cases cover refuse, allow, missing file, null root, bad JSON)
- [x] Restart after dashboard changes respected (no apps/dashboard change)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261212-004636-codex-step-protected-paths-move-review.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 4 (and in Affected files for pipeline-implement), also change the line "A value that changes after load (`export let`) does not survive a copy or a re-export: export a getter function." so that it names the copy (a generated object, a spread, a const that reads it once) and says that a live ES re-export keeps the binding. Add pipeline-implement to the `live ES re-export` rendering assertion in Tests. (evidence: skills/bootstrap-project/templates/modules/codex/dot-codex/skills/pipeline-implement/SKILL.md:32 against the plan's Decision line 33)
2. Align parent item 3 ("`export let` behind a copy or re-export") with the decision: "behind a copy (a live re-export is fine)". (evidence: .plans/20261209-132913-codex-per-step-parent.md:21)
3. In step 8, let the test-reviewer judge a move from the diff too ("or the diff shows a deleted or renamed file next to a new file"): the agent also runs outside skill-4-verify, where no gate ran. (evidence: skills/bootstrap-project/templates/modules/test-review/dot-claude/agents/test-reviewer.md:33)

ADD THESE EDGE CASES:
- Code moved between two files that both already exist (no R, D, A or untracked line): name it as a limit of the move gate, or widen the gate.
- The gate's merge base uses the local base branch, which can be behind origin in a worktree: note it (same as Step 0), or use origin/<base> when it exists.

Do not change anything the validation did not flag.
```
