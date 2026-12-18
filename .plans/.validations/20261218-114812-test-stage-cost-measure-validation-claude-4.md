**Validation round:** 4

## Plan validation: 20261218-114812-test-stage-cost-measure.md

**Verdict:** APPROVE WITH CHANGES

Focus: the round-3 edits (throwaway clone in `scopeVariants`, `sortLines` `other` class, `--repo` and the isolated `main` test, Codex window, "After the merge (hand run)", allow rules). No blocking issue found. Fixed or rejected findings of rounds 1 to 3 are not repeated.

### Blocking issues

None.

### Non-blocking concerns

- [Edge case / isolated main test] The `main` test uses a temp git repo with the default `--ref origin/main`, which does not exist in that repo. Then `git log origin/main` exits 128. Step 9 says only that a missing merge commit or a one-parent commit gives `{ reason }`. It does not say what happens when git cannot read the ref. If `prCommits()` throws, `main` can crash and not print "scope `n/a` with a reason" — plan step 9 and the `main` case of Tests; `git()` throws on a non-zero exit (`skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:104-106`, `execFileSync`). Suggestion: in step 9, say "a ref or a commit that git cannot read → `{ reason }`". In the test, either keep the missing ref on purpose (and assert that reason) or pass `--ref HEAD`.
- [Edge case / Codex window] Step 10 lets a run go on with no `.log`. But the Codex window uses `to` = the change time of the run log (decision "The Codex window"). With no log, `to` has no value, and the plan does not name the output. `runStats()` gets `logMtimeMs` from the log only (`apps/dashboard/features/insights/run-stats.mjs:320`), and `codexRunUsage()` returns null when `to` is not finite (`run-stats.mjs:88`). Suggestion: add "no run log → the Codex parts print `n/a: no run log`", and assert it in the `main` test, which has no log.
- [Clone safety] The plan runs `git clone --shared --no-checkout` and then `checkout --detach` in the temp folder. This writes nothing into the source repo: a local clone only reads it, and `--shared` only writes `objects/info/alternates` inside the clone. But the checkout runs the `post-checkout` hook. A global `core.hooksPath` or an `init.templateDir` with hooks then runs a hook in the temp clone. Suggestion: run both calls with `-c core.hooksPath=/dev/null` (and `--template=` on the clone), so a measurement never runs a hook. `codex-step.mjs sortFailures()` has the same exposure with `git worktree add` (`.claude/scripts/codex-step.mjs:486`), so the hook guard is optional.
- [Measurement scope] `sortLines()` counts only `- failed:` lines. The parent plan's plan 3 is about "sorts old base failures right" (parent line 35 and the plans list). The `codex-step.mjs sort` output also has `- base failure:` and `- flaky:` lines (`.claude/scripts/codex-step.mjs:498,508`), and the Codex skill copies them under `## Test runs` (`.codex/skills/pipeline-test/SKILL.md:21-25`). Suggestion: also count `baseFailures` and `flaky`, so plan 3 gets its baseline from the same run.
- [Goal example] The Goal still predicts "3 failed files, 0 in the diff, 3 only scoped tests" for #340. With the new `other` class, some of these 3 can be `other`. The plan does not say that the 2026-12-18 probe sorted them by `<why>`. Suggestion: write "for example", or add `other` to the expected line.
- [Commands row] Step 12 adds an `AGENTS.md` Commands row and no `stack.extraCommands` entry in `.claude/bootstrap.json`. This follows the precedent of the hand-run A/B rows, which are not in `bootstrap.json` either (grep: no `ab-test/ab.mjs` in `.claude/bootstrap.json`). An edit there would need "(owner, by hand)". Accept as is, or name the precedent in step 12.

### Checked round-3 edits (evidence)

- `changeOf(tmp, base, null)` in the clone: it runs `git merge-base HEAD <base>` (`suite-mark.mjs:421`). `base` is a commit hash from `prCommits()`, and the clone reads the objects of `root` through `--shared` alternates, so the hash resolves even though the clone does not copy `refs/remotes/origin/*`. `base` is an ancestor of `head`, so the merge base is `base`. The clone has no untracked files, so `changedPaths()` (`suite-mark.mjs:137-142`) gives the PR diff. OK.
- The source repo stays unchanged: `git clone <local path>` only reads the source. No worktree record and no `prune`, unlike `sortFailures()` (`codex-step.mjs:486,511-513`). The test compares `git worktree list --porcelain` and `git for-each-ref` before and after the call. OK.
- The gitlink fixture gives `unknown`: a non-recursive checkout makes an empty folder `sub`. `entryOf()` sees a folder (`suite-mark.mjs:211`). `isSubmodule()` is true from the index (`:190`). `git -C sub rev-parse --show-toplevel` finds the clone root, whose real path differs (`:215-216`). The result is `160000:uninitialized`, which `changeOf()` puts in `unknown` (`:427`). This is checked by reading only, not by a run. If git did not make the empty folder, `entryOf` would give `null` = `baseEntry` (`null`), and the test would fail and show it. OK as planned.
- `sortLines` against `sortFailures()`: `in the change` comes from both "a file of the change" and "a scoped test of it" (`codex-step.mjs:495`, flaky rule `touched`), so the split into `inDiff` and `scopedOnly` by `diffFiles` is right. Other reasons: `flakyFiles` reasons such as `not a test file: …` and `unknown submodule: …` (`:495`), `fails alone; no base check (…)` (`:500`), `fails on the branch, not on <base>…` (`:503,506`), and `sort exit 2: …` (`.codex/skills/pipeline-test/SKILL.md:25`). All of them fall into "any other `<why>`" → `other`. OK.
- Codex window against `runStats()`: the earlier of Launched (local time) and the first log timestamp (`run-stats.mjs:192-196`), `to` = the log mtime (`:204,320`), slack ±1 min once (`:23,104`), `PROMPT_RE` and `AGENTS_TEXT` (`:15,21,113-115`). The decision mirrors these. OK, but see the missing-log concern above.
- PR commits: `origin/main` has `Merge pull request #359 from …` with parents `1b069b01 7e5561a7`, where the head is a "merge main into" commit (`git log origin/main --merges`). The merge base = `1b069b01`, so base..head is the PR's net change. The decision already says that the report's own scoped count is printed next to it.
- `reportFacts` sources: `codex <step>: started` (`.claude/scripts/auto-pipeline.sh:1147`); `test engine: codex → claude (…)` (`.claude/skills/skill-auto-pipeline/phase-implement-test.md:13`); `test step` gate (`.claude/skills/skill-3-test/SKILL.md:143`); `scoped: <k> test files (…)` (`suite-mark.mjs:938`). OK.
- Breaking changes: grep `importGraph(\|testsOf(` gives exactly the 5 files that the plan names. Lane: `lane-check.mjs plan` prints `full (R1 size: 6 files, limit 4)`, which matches the header.
- "After the merge (hand run)": it is outside How to verify, it says that the command has no allow rule, and it names who runs it. It matches the parent's "the lead chat runs it on the 6 runs" (parent line 35). OK.
- How to verify allow rules: `node .claude/scripts/check-slot.mjs one …` → `Bash(node .claude/scripts/check-slot.mjs *)` (`.claude/settings.json:38`, also `RUN_EXTRA_ALLOW` in `.claude/scripts/auto-pipeline.sh:82`). The two `grep -n` lines → `Bash(grep *)` (`.claude/settings.json:25`). No deny rule matches (`.claude/settings.json:55-70`). No test runner runs outside the test line. All 4 test files exist or are created by the plan. Each command can fail.

### Edge cases the plan should address

- `--ref` that git cannot read (or a temp repo with no `origin/main`) → `{ reason }`, not a crash.
- A run with no `.log` → the Codex window has no `to` → the Codex parts print `n/a` with a reason.
- A global git hook (`core.hooksPath`) during the throwaway checkout.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint; n/a)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261218-114812-test-stage-cost-measure.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 9, say that a --ref or a commit that git cannot read gives { reason } (the scope part prints n/a), not an exception. In the main test, either assert that reason for the temp repo with no origin/main, or pass --ref HEAD. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/suite-mark.mjs:104-106 throws on a non-zero git exit)
2. In the Codex window decision or step 10, say: no run log → no `to` → the Codex parts print `n/a: no run log`; assert it in the main test (it has no log). (evidence: apps/dashboard/features/insights/run-stats.mjs:88,320)
3. In step 9, run the throwaway clone and its checkout with `-c core.hooksPath=/dev/null` (and `--template=` on the clone), so no global post-checkout hook runs during a measurement. (evidence: .claude/scripts/codex-step.mjs:486 has the same exposure)
4. In step 6, also count the `- base failure:` and `- flaky:` lines of the -codex-test.txt block (baseFailures, flaky), so plan 3 gets its baseline. (evidence: .claude/scripts/codex-step.mjs:498,508; .codex/skills/pipeline-test/SKILL.md:21-25)
5. In the Goal example, mark the sort-line numbers as an example or add the `other` count. They were predicted before the `other` class existed.

ADD THESE EDGE CASES:
- --ref missing in the repo → reason, no crash.
- No run log → Codex parts n/a with a reason.
- A global git hook during the throwaway checkout.

Do not change anything the validation did not flag.
```
