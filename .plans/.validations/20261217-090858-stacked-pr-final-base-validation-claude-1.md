**Validation round:** 1

## Plan validation: 20261217-090858-stacked-pr-final-base.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancies / completeness of the PR base change] The plan changes the PR base only in skill-5-ship Step 6 item 2. A second place tells someone to open the PR of a run with the run base: the commit-mode hand-off block of `phase-document-commit.md`. — `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md:96` (`gh pr create --draft --base <base> --title "<commit title>" --body-file <abs-path-to-pr-body>`), and item 3 at line 87 ("append the hand-off with the real worktree path, base, …"). — In a stacked run in "full" (commit) mode, `<base>` is the report Base `auto/<parent>`. The owner copies the hand-off and opens the PR to the parent branch. That is the old behaviour that D15 removes: the next plan of the chain cannot stack (`afterVerdict()` at `apps/dashboard/features/watcher/go-after.mjs:50` and `stack_pr_of()` at `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:272` wait), and the new Merge guard does not help, because the PR goes to `auto/<parent>`. Step 3 of the plan edits only line 60 of this file, and the Context fact "The run's PR base comes from skill-5-ship Step 6 item 2" (plan line 27) misses this path. — Fix: add a step that says, in the commit-mode hand-off of `phase-document-commit.md`, that a stacked run (the report has a `- **Final base**:` line) writes the final base into the `gh pr create --base` line. Add `phase-document-commit.md` to the Step 6 sentence check of plan step 10, or add a separate test check of the hand-off text, so the test fails without the change. Add the file to Breaking changes.

### Non-blocking concerns

- [Reference implementation / parent plan text] The closed-parent refusal text differs from D4 of the parent plan without a reason. D4 (`.plans/20261216-101615-stacked-plans-parent.md:32`) says "run the plan again from <final base>."; plan step 6 (line 95) says "run the plan again from its base." — The guard has the report text already, so it can read the `- **Final base**:` line (the pattern of `runBase()`, `apps/dashboard/features/pr/routes.mjs:418`). Use the D4 text, or say why not.
- [Edge case / fail-closed for every PR] Step 7 refuses every merge (also of a PR that is not stacked) when the head read fails (`Cannot read PR #<n>: try the merge again.`). Today a merge depends only on `gh pr merge` (`apps/dashboard/features/pr/routes.mjs:329`). — Consider: first find the slug from the cached PR list or from the report files, and do the fresh GitHub head read only when the report of that slug has a `- **Stacked on**:` line. The fresh read then still protects the stacked case (AGENTS fork rule), and an unstacked merge does not get a new failure path. If you keep the plan's order, say in Breaking changes that a failed head read now blocks every merge.
- [Tests / existing consumer] `apps/dashboard/features/pr/dashboard-github.test.mjs:164` (the real merge test) goes through the new guard. Its fake gh (`apps/dashboard/test/dashboard-helpers.mjs:62-63`) ignores `--jq` and answers `{ body, baseRefName, headRefName }` with no `head` key, so the guard gives null and the test still passes. Name this file in Tests (or Breaking changes) as a consumer that must stay green, and add it to "How to verify" (`node .claude/scripts/check-slot.mjs one apps/dashboard/features/pr/dashboard-github.test.mjs`).
- [Edge case / state case] `STACK_PR_JQ = '{merged_at, state}'` gives the REST state (lowercase `open` or `closed`). `goAfterCheck()` lowercases the state before the verdict (`go-after.mjs:80`). Say that the guard lowercases it too, and add a test with `"OPEN"`, so a change to the read (for example `gh pr view --json state`, which gives `OPEN`) does not turn an open parent into the "closed with no merge" text.
- [Discrepancies / stale comments] Two more texts still say that the PR goes to the parent branch, and the plan does not change them: `skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1648` ("a stacked launch: a value, and one plan (its PR goes to the stacked branch)") and `apps/dashboard/features/conductor/conductor.mjs:166` ("its PR goes to the parent's branch, so the owner merges the parent first"). Update both comments with step 5 and step 8.
- [Discrepancies / leftover placeholder] Step 2 keeps the sentence "`<base>`, `<n>` and `<final base>` come from the report lines (… `- **Final base**:`)" (`skill-5-ship/SKILL.md:240`, `phase-document-commit.md:60`), but the new quoted text has no `<final base>`. Drop `<final base>` and the Final base line from that sentence, or say why it stays.
- [Context accuracy / skill-6-finish interactive] Plan line 32 says the body tree, the sheet and `pr-body` compare with the run base. That is true for the pipeline (`phase-ship-finish.md:59` passes `--base <base>`). An interactive `/skill-6-finish <PR#>` takes `--base` from the PR's `baseRefName` (`skills/bootstrap-project/templates/modules/decision-sheet/dot-claude/skills/skill-6-finish/SKILL.md:12`), which is now the final base. Then Part 3 merges the final base, and the sheet and `pr-body --base origin/<base>` (line 147) cover the parent's change too. Name this as a known limit (or say that the owner passes `--base auto/<parent>`).
- [How to verify] `grep -c "this PR moves to" …/skill-5-ship/SKILL.md` prints 0 but exits 1 when nothing matches, so a run can read the correct result as a failure. It also checks only one of the three template files. Prefer a check that the step 10 test already makes (no rendered skill has `this PR moves to`), or grep the whole `skills/bootstrap-project/templates/core/dot-claude/skills` folder and say "no output, exit 1 is the pass".
- [Estimates vs measurements] The header says "R1 size: 13 files, limit 4". Affected files lists 14 entries. Name the command that measured it (`node .claude/scripts/lane-check.mjs plan <plan .md>`), or fix the count.
- [Interactive ship] The new Step 6 sentence triggers only on the report's Final base line. An interactive `/skill-5-ship` on a stacked branch has no report and opens the PR to `--base`. One short note ("interactive: pass the final base as --base") would close the gap.

### Edge cases the plan should address

- A commit-mode stacked run that the owner ships by hand from the hand-off (the blocking item): the PR must go to the final base.
- The parent PR merged, but the PR update has not merged the base into the child yet: the guard allows the merge. GitHub then merges the child with the parent's original commits next to the squash commit. This is usually clean, but a parent that got commits after the child started can conflict. Say that this is expected (child 3 handles new parent heads) or that the guard waits for the PR update.
- A head read that fails for a PR that is not stacked (see the fail-closed concern).
- An old stacked PR whose base is still `auto/<parent>` (opened before this change): the guard reads its report, finds `Stacked on`, and refuses while the parent is open. That is correct, but name it in "Old data", so the owner knows that the Merge button now refuses such PRs too.
- No `autoRunsDir` on the project (a project with no pipeline) and a report that is missing: the plan gives null for both. Keep a test for the missing autoRunsDir case (`path.join(undefined, …)` throws).

### Checklist

- [ ] All referenced files, lines, sections and symbols exist as stated (all cited texts exist: skill-5-ship lines 139, 240 and 406, phase-document-commit.md line 60, unit-suite.md line 28, auto-pipeline.sh usage line 27 inside `usage()` `sed -n '2,50p'` at line 129, contracts.md rows 20 and 21, `runPrAction()` at routes.mjs:315-356, `runBase()` at 404-420, `fakeCtx()` at routes-github.test.mjs:28-72, the rendered-skills test at bootstrap-project-stacked-base.test.mjs:289-311, the go-after.mjs comment at line 49. The fact "the PR base comes only from Step 6 item 2" misses phase-document-commit.md:96)
- [x] Reference implementation mirrored, deviations justified (except the D4 text)
- [ ] Breaking changes for changed symbols listed (consumer search done; missing: the commit-mode hand-off and dashboard-github.test.mjs:164)
- [x] Wiring & registration matches the code (same feature folder, no KNOWN_USES entry; the guard uses only `ctx.gh`, which `GITHUB_NEEDS` lists at routes.mjs:17)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no new endpoint; the merge action has success, refusal, read failure and fork cases)
- [x] Restart after dashboard changes respected (Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (templates only; no root CLAUDE.md change)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (allow rules exist: `Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in `.claude/settings.json`, no deny match; the `grep -c` line exits 1 when it passes)

```
Update the plan at .plans/20261217-090858-stacked-pr-final-base.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Add a step that changes the commit-mode hand-off of skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md (the `gh pr create --draft --base <base>` line, and item 3 "append the hand-off with … base"): in a stacked run (the report has a `- **Final base**:` line) the hand-off uses the final base. Fix the Context fact "The run's PR base comes from skill-5-ship Step 6 item 2", list the hand-off under Breaking changes, and add a test check in test/bootstrap-project-stacked-base.test.mjs that fails without the change. (evidence: phase-document-commit.md:87 and :96)

SHOULD FIX:
1. Use the D4 refusal text "run the plan again from <final base>." (read the Final base line of the report), or give the reason for the difference. (evidence: .plans/20261216-101615-stacked-plans-parent.md:32; plan step 6)
2. Decide whether a failed head read may block an unstacked merge; prefer the report check first and the fresh head read only for a stacked candidate, or list the new failure path under Breaking changes. (evidence: apps/dashboard/features/pr/routes.mjs:322-330)
3. Name apps/dashboard/features/pr/dashboard-github.test.mjs as a consumer (its fake gh answers the head read with no `head` key, so the guard gives null) and add it to How to verify. (evidence: dashboard-github.test.mjs:164; apps/dashboard/test/dashboard-helpers.mjs:62-63)
4. Lowercase the parent state in the guard, as goAfterCheck() does, and test `"OPEN"`. (evidence: apps/dashboard/features/watcher/go-after.mjs:80)
5. Update the stale comments at skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1648 and apps/dashboard/features/conductor/conductor.mjs:166.
6. In step 2 and step 3, drop `<final base>` and the Final base line from the "come from the report lines" sentence, because the new quoted text has no `<final base>`. (evidence: skill-5-ship/SKILL.md:240, phase-document-commit.md:60)
7. Name the interactive /skill-6-finish limit: its --base defaults to the PR's baseRefName (now the final base), so its merge, sheet and pr-body cover the parent's change. (evidence: skill-6-finish/SKILL.md:12, :147)
8. Replace the `grep -c` verify line (it exits 1 when it passes, and checks one file only) with a check over the whole template skills folder and say that no output is the pass, or rely on the step 10 test.
9. Name the command that measured "R1 size: 13 files" or fix the count (Affected files lists 14).

ADD THESE EDGE CASES:
- A commit-mode stacked run shipped by hand from the hand-off.
- The parent merged, the PR update has not run yet: the guard allows the child merge.
- An old stacked PR on an auto/ base: the guard refuses it while the parent is open.
- A project with no autoRunsDir, and a missing report: the guard gives null (test it).
- Interactive /skill-5-ship on a stacked branch has no report: pass the final base as --base.

Do not change anything the validation did not flag.
```
