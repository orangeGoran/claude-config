**Validation round:** 1

## Plan validation: 20261217-234031-stacked-parent-merged-before-ship.md

All file facts were checked against `origin/auto/20261217-090858-stacked-pr-final-base` (PR #373), as the briefing asked.

**Verdict:** NEEDS REWORK

### Blocking issues

- [Edge case / parent plan D15] **The default fresh-sessions chain gives Finish the old base.** Step 8 tells item 7.6 to run `ship.mjs base` only "when the report's Base still starts with `auto/`". Fresh sessions are on by default: `fresh_flag()` uses `${AUTO_PIPELINE_FRESH_SESSIONS:-1}`, and the default is `--fresh-sessions=all` (auto-pipeline.sh:920-925 on the #373 branch). Cut (d) ends the session after item 7 reaches `PR OPEN` (phase-ship-finish.md, "Cut after item 7"). The next session starts from the fixed chain prompt `prompt="$chain --start-at=$phase …"` (auto-pipeline.sh:1357). That prompt still holds `--base=$run_base`, which is `auto/<parent>` (auto-pipeline.sh:1906). At that point Ship has already written `sprint/demo` into the report, so the item 7.6 check is skipped. Finish then gets `--base auto/<parent>`. Finish uses `<base>` for the decision sheet and for `run-report.mjs pr-body --base origin/<base>` (skill-6-finish/SKILL.md:146-147 of the decision-sheet module). The result is a wrong sheet or diff, or a failure when the local ref is gone. The same gap happens after a compaction, and when a resume's `ship.mjs base` switches the report under a live session (see the next finding). — **Fix:** In skill-5-ship Step 1 and in item 7.6, use the condition "the report has a `- **Final base**:` line" and drop "the Base starts with `auto/`". Always take `<base>` from the `base:` line. `ship.mjs base` already prints `stack: none` and `base: <report Base>` with no network when the Base is no `auto/` branch. Then a switched report always wins over the `--base` of the prompt. Add a rendered-skill test for this condition.

- [Edge case / parent plan D15 / wrong data] **A resume before Ship switches too early, so the run reviews and commits against the wrong base.** Step 6 switches the report Base in `--resume` at any phase. Then the new session gets `--base=sprint/demo` before its HEAD has merged `origin/sprint/demo`. Every phase before Ship diffs against `origin/<base>`:
  - skill-3-test/SKILL.md:27: `git diff --name-only <base ref>...HEAD`
  - phase-verify.md:7: `/skill-4-verify … --base origin/<base>`
  - the handoff file, skill-auto-pipeline/SKILL.md:116: `git merge-base HEAD origin/<base>`

  Parent PR #400 was squash-merged, so its own commits are not ancestors of `sprint/demo`. Those diffs then hold the parent's whole change. This breaks D15 of the parent plan: "the run reviews only its own change against that branch" (.plans/20261216-101615-stacked-plans-parent.md:44). Worse, `ship.mjs case` (ship.mjs `planCommit()`: `git log --no-merges -1 origin/<base>..HEAD`) returns a commit of the parent as the "plan commit". `whichCase()` then gives `after-commit` before the plan's work is committed, so phase-document-commit skips the commit. — **Fix:** In `--resume`, switch only when the run is at Ship (for example, the Timeline has a `commit:` line from `ship.mjs commit`). Before that, a merged parent with a gone branch must not switch. Keep the stacked base when `refs/remotes/origin/auto/<parent>` still exists locally; Ship switches later. Else stop with today's text. Add an end-to-end case: resume before the commit keeps `--base=auto/<PARENT>`. Also add a note on `fetch.prune=true`: with it, the local ref can already be gone.

- [Breaking changes / Affected files] **Step 10 changes the Ship row, but one test that reads it is not listed.** test/bootstrap-project-ship-rules.test.mjs:16 asserts the old row with a regex: `Ship: git facts, tree mark, commit and merge \(pipeline runs\) … <preflight or case or commit or merge>`. This file is in neither Affected files nor Breaking changes, and How to verify runs it (`check-slot.mjs one test/bootstrap-project-ship-rules.test.mjs`). After step 10 it fails. — **Fix:** Add `test/bootstrap-project-ship-rules.test.mjs` to Affected files, Breaking changes and step 10, with the new row text. In the same test, check that `Bash(node .claude/scripts/ship.mjs base --report *)` is in the overlay only in "pr" mode.

### Non-blocking concerns

- [Edge case / race] **Step 6 writes the report before the live-session checks.** The resume's stacked fetch runs at auto-pipeline.sh:1550-1553. That is before `need_tools`, before the pgrep and chain-pid checks (1558-1567) and before `refuse_if_run_live` (1569). Today that block only reads; after this plan it rewrites the Base line and adds a Timeline line. A resume that is refused with "already running" has then already changed the report of a live run. — Suggestion: move the stacked block below `refuse_if_run_live`, or at least below the chain-pid check.

- [Security / existing pattern] **The `ship base: <first line>` error can print the remote URL.** Step 2 throws the first stderr line of `git ls-remote`. That line can hold a remote URL with a token. The existing code hides fetch output on purpose:
  - `ship.mjs merge` uses `catch { throw new Error('fetch failed'); }`.
  - The launch test asserts "the fetch output is not printed: it can hold a remote URL with a token" (test/bootstrap-project-stacked-base.test.mjs, gone-parent case).

  Skill-5-ship Step 1 (step 7 of the plan) copies this first line into `BLOCKED: stacked base unknown (…)`, and that text can reach notifications. — Suggestion: throw a fixed text, `ls-remote failed (exit <n>)`. Add a selftest check that an origin URL with `user:pass@` does not show in the output.

- [Edge case] **A parent PR that merged into another branch.** `gh pr view <n> --json state,mergedAt,headRefName` does not read `baseRefName`. Suppose #400 was retargeted and merged into `develop`, while the report says Final base `sprint/demo`. The switch then opens the PR on a base that does not have the parent's code. The Merge guard compare (routes.mjs:376, `compare/<merge sha>...<head>`) never becomes `ahead`. — Suggestion: also read `baseRefName`. Refuse (exit 1) when it is not the Final base, with a text in the style of `stack_pr_of()` ("goes to X, not to Y").

- [Compile / runtime] **`set -u` and `RUN_FINAL_BASE`.** The script runs with `set -euo pipefail` (auto-pipeline.sh:51), and the tests run `write_run_settings` directly through `pipelineBash` (test/bootstrap-project-helpers.mjs:53: `set -euo pipefail`). None of them set `RUN_FINAL_BASE`. — Suggestion: in step 5, read it as `${RUN_FINAL_BASE:-}`, as `${RUN_BASE:-$BASE_BRANCH}` does (auto-pipeline.sh:478).

- [Wiring] **The bootstrap `verify.mjs` deny-overlay list does not check the new rule.** skills/bootstrap-project/scripts/verify.mjs:147-152 lists every overlay command, so a project deny rule that blocks one is reported. The plan does not add `node .claude/scripts/ship.mjs base --report x.md` there. — Suggestion: add it, and add verify.mjs to Affected files.

- [Tests / harness] **The `repoTest` `ship()` helper always adds `--base main`** (ship.selftest.mjs:102), and `parseArgs` of `base` refuses `--base`. — Suggestion: in step 4, call the new cases through `invoke('base')`. Install a fake gh in every "no gh call" case, so the real `gh` on PATH is never called: `bin/gh` exists only after `gh()` runs.

- [Edge case] **The final-base ref can be missing or old at the first preflight.** After the switch, `ship.mjs preflight` reads the local `origin/sprint/demo` (`git log origin/<base>..HEAD`). This happens before `ship.mjs merge` fetches. When the ref is old, the `commits:` and `changelog entry:` lines hold the parent's commits. — Suggestion: after a switch, let `ship.mjs base` fetch `+refs/heads/<final>:refs/remotes/origin/<final>`. No allow rule is needed, because the script runs it. Or note why the old values do not matter.

- [Estimates vs measurements] **The lane line has the wrong file count.** It says "R1 size: 14 files", but Affected files lists 12, or 13 with the missing ship-rules test. No command is named for the count. — Suggestion: run `node .claude/scripts/lane-check.mjs plan <plan>` after the fix and copy its count.

- [Validation of the Final base] **Step 2 accepts more than a run base.** Its Final base check only refuses `auto/` and characters outside `[A-Za-z0-9._/-]`. A value such as `staging` or `-x` passes, and `ship.mjs base` writes it into the Base line. The resume's second `report_base_problem` then stops on it. In Ship, the allow rules have no merge rule for it, so the run stops later with a "denied" error. — Suggestion: refuse a value that starts with `-`. State in the plan that ship.mjs does not know `BASE_BRANCH`, so the later check is the guard.

### Edge cases the plan should address

- A resume before the commit phase while the parent merged and its branch is gone. The run must keep reviewing against `auto/<parent>` (D15).
- The default `--fresh-sessions=all` chain: the session after cut (d) gets the launch `--base=auto/<parent>`. Item 7.6 must take the base from the report.
- A compaction after the switch inside one session, when the prompt still says `--base=auto/<parent>`.
- A resume asked while a session of the same run is still live: no report write before the live checks.
- A parent PR merged into a branch other than the Final base.
- `fetch.prune=true` (or another run's `git fetch --prune`) removes the local `origin/auto/<parent>` ref before Ship.
- An `ls-remote` or `gh` error text that holds a credentialed URL.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. ship.mjs `OPTIONS`/`main()`/`checkReport`/`timeline`, `movedReport()` (pr-update.mjs:229), `stackHold()` (routes.mjs:354), stack-hold.mjs, the resume block (auto-pipeline.sh:1548-1553), `write_run_settings()` (473), the contracts.md rows 18-20 and `## Ship script`, render.mjs `usageRows` (679), and the docs paragraph (plans-dashboard.md:109) are all there.
- [x] Reference implementation mirrored, deviations justified. `switchedReport()` copies the `BASE_LINE` rules of `movedReport()`. The reason it is a copy and not an import is valid.
- [ ] Breaking changes for changed symbols listed (consumer search done): test/bootstrap-project-ship-rules.test.mjs:16 is missing.
- [ ] Wiring & registration matches the code: the verify.mjs deny-overlay list is missing. `repoRunDirs()` from the worktree cwd does resolve the main checkout's `.plans/auto-runs` (run-report.mjs:828), so the resume call works.
- [x] Scope stays inside the goal; no open decision is taken silently. The plan records its owner decision A of #375 and its own "keep Stacked on" decision.
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint: N/A (no HTTP endpoint). The resume-before-commit case and the fresh-sessions case are missing.
- [x] Restart after dashboard changes respected (no apps/dashboard change).
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected. The plan uses "web repo", made-up slugs and Ana Example. The real slugs in the Goal name no client.
- [x] Global rules affect every project respected (bootstrap template texts stay generic).
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected.
- [x] Docs: current state only respected.
- [x] Contracts respected (no contract source; the gh JSON fields `state`, `mergedAt`, `headRefName` are real `gh pr view` fields).
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. All five commands go through `check-slot.mjs`, which `Bash(node .claude/scripts/check-slot.mjs *)` allows (.claude/settings.json:38), and no deny rule matches them. But `check-slot.mjs one test/bootstrap-project-ship-rules.test.mjs` fails after step 10 until that test is updated.

```
Update the plan at .plans/20261217-234031-stacked-parent-merged-before-ship.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 7 (skill-5-ship Step 1) and step 8 (phase-ship-finish item 7.6), change the condition to "the report has a `- **Final base**:` line" (drop "the Base starts with auto/") and always take <base> from the `base:` line of `ship.mjs base`. Reason: the default --fresh-sessions=all chain starts the item 7.6 session with the launch prompt `--base=auto/<parent>` (auto-pipeline.sh:920-925, 1357, 1906) after Ship already switched the report, so item 7.6 would pass the old base to Finish (skill-6-finish SKILL.md:146-147 uses it for the sheet and pr-body). Add a rendered-skill test for the new condition and name the fresh-session and compaction cases in the Tests section. (evidence: auto-pipeline.sh:1357 and 1906 on the #373 branch)
2. Limit the switch in `--resume` (step 6) to a run that reached Ship (for example, the Timeline has a `commit:` line). Before that, keep the stacked base when refs/remotes/origin/auto/<parent> exists locally and the parent merged, else stop with today's text. Reason: an early switch makes `origin/<base>...HEAD` diffs (skill-3-test SKILL.md:27, phase-verify.md:7, the handoff merge-base) hold the squash-merged parent's change, against D15 (parent plan line 44), and `ship.mjs case` takes a parent commit as the plan commit (`planCommit()` + `whichCase()` → after-commit), so the plan's work is not committed. Add an end-to-end resume case before the commit. (evidence: ship.mjs planCommit/whichCase; .plans/20261216-101615-stacked-plans-parent.md:44)
3. Add test/bootstrap-project-ship-rules.test.mjs to Affected files, Breaking changes and step 10: its line 16 asserts the old Ship row text, and How to verify runs it. Also check the ship base overlay rule only in "pr" mode there. (evidence: test/bootstrap-project-ship-rules.test.mjs:16)

SHOULD FIX:
1. Move the stacked fetch and switch block of `--resume` below the live-session checks (pgrep, chain pid, refuse_if_run_live), so a refused resume never writes the report of a live run. (evidence: auto-pipeline.sh:1550-1569)
2. Make `ship.mjs base` throw a fixed text on an ls-remote error (`ls-remote failed (exit <n>)`), as `ship.mjs merge` does with `fetch failed`. Do not print git stderr: it can hold a token URL. Add a selftest. (evidence: ship.mjs merge catch; stacked-base test "the fetch output is not printed")
3. Read `baseRefName` in the gh call and refuse (exit 1) when the parent PR did not go to the Final base. (evidence: routes.mjs:376 compare would never be ahead)
4. Use `${RUN_FINAL_BASE:-}` in write_run_settings: the script and pipelineBash run with set -u. (evidence: auto-pipeline.sh:51, test/bootstrap-project-helpers.mjs:53)
5. Add `node .claude/scripts/ship.mjs base --report x.md` to the deny-overlay command list of skills/bootstrap-project/scripts/verify.mjs and list that file. (evidence: verify.mjs:147-152)
6. In step 4, say that the base cases use `invoke('base')`, not `ship()`, which always adds `--base main`, and that each "no gh call" case installs a fake gh first. (evidence: ship.selftest.mjs:101-103)
7. After a switch, let `ship.mjs base` fetch +refs/heads/<final>:refs/remotes/origin/<final> so the first preflight reads a fresh ref, or state why an old ref is harmless. (evidence: ship.mjs preflight reads origin/<base>..HEAD before the merge fetch)
8. Fix the lane line count (14 vs the 12 or 13 listed files), measured with `node .claude/scripts/lane-check.mjs plan <plan>`.
9. In step 2, refuse a Final base that starts with `-`, and say that the later report_base_problem and the allow rules guard a value that is not a run base.

ADD THESE EDGE CASES:
- Resume before the commit phase with a merged parent and a gone branch (keep reviewing against auto/<parent>).
- The fresh-sessions chain session after cut (d), and a compaction after the switch.
- A resume asked while a session of the run is live.
- A parent PR merged into a branch other than the Final base.
- fetch.prune removes the local origin/auto/<parent> ref.
- An ls-remote or gh error text with a credentialed URL.

Do not change anything the validation did not flag.
```
