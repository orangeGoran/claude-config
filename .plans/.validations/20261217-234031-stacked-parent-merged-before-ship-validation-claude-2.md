**Validation round:** 2

## Plan validation: 20261217-234031-stacked-parent-merged-before-ship.md

**Verdict:** APPROVE WITH CHANGES

TLDR: Most round 1 fixes are correct: the live-run guard order, the single atomic write, the final-base fetch, the fixed error texts, `set -u`, verify.mjs and the selftest harness use. Two gaps are left. (1) The plan-commit condition reads only the Timeline `commit:` line, and the by-hand commit paths do not write that line. (2) The resume can still switch before item 5.6, so the decision sheet reviews the parent's code. Both are small text changes.

Note: PR #373 is merged now (`git log origin/main` shows `4f90309d Merge pull request #373`). The key files on `origin/main` are the same as on `origin/auto/20261217-090858-stacked-pr-final-base` (`git diff --stat` of ship.mjs, auto-pipeline.sh, skill-5-ship/SKILL.md, phase-ship-finish.md and the stacked-base test is empty). The facts below were checked against that branch.

### Blocking issues

- [Correctness / plan-commit condition] The switch needs a Timeline `commit:` line (Decisions "The switch needs the plan commit", step 3). Some commit paths make the plan commit and do not write that line. In `phase-document-commit.md:53`: "Exit 1 `tree changed` … a second time in a row → sub-items 1 to 3 by hand. Exit 1 with another reason → sub-items 1 to 3 by hand. Exit 2 → … else sub-items 1 to 3 by hand". Sub-items 1 to 3 (`phase-document-commit.md:47-51`) are `git add` and `git commit`, with no Timeline `commit:` line. Only `ship.mjs commit` (ship.mjs: `timeline(file, \`commit: ${committed} …\`)`) and the exit-2 "commit exists" branch write it. The fast lane uses the same item 6 (`phase-fast.md` item 5), so it has the same gap. Result: the plan commit exists, the parent merged and its branch is gone, but `ship.mjs base` prints `stack: PR #<n> merged before the plan commit: run the plan again from <final>` → Ship stops `BLOCKED` and tells the owner to run the plan again, which is wrong. A resume does not help: step 6 keeps the stacked base (the local ref exists), and Ship refuses again. Fix (choose one, and name it in step 3 and Contracts): (a) `ship.mjs base` also accepts the plan commit from git: `git cat-file -e HEAD:.plans/done/<slug>.md` (the plan's move to `.plans/done/` is in the one plan commit, `phase-document-commit.md:47`, and a squash of the parent cannot hold this file). Or (b) add to `phase-document-commit.md` item 6 that the by-hand path writes the Timeline line `commit: <sha> <subject>` with `run-report.mjs timeline` after the `git commit`, add that file to Affected files, and add a rendered-text test. (a) is safer because it does not depend on a skill text. Add a selftest case: no Timeline `commit:` line, but `.plans/done/<slug>.md` is committed → `stack: switched`.

- [Correctness / D15 review scope: round 1 C2 fix not complete] Step 6 switches in the resume whenever the plan commit exists. But a commit-mode run resumed in "to PR" mode then runs item 5.6 (After the commit) before Ship. Item 5.2 decides from `git log --format=%s origin/<base>..HEAD` (`phase-document-commit.md:21-22`), and item 5.6 follows the decision sheet "as in item 5.3" with `--base origin/<base>` (`phase-document-commit.md:26`). The sheet diffs from `git merge-base <base> HEAD` (`templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:44`). After the switch, `<base>` is `sprint/demo`. The merge base of HEAD and the new `origin/sprint/demo` is the old fork point, so the sheet reviews all of the parent's unsquashed commits too. Round 1 named this problem (decision log C2: "pre-Ship diffs … would hold the parent's commits"). Example: (1) Plan B runs in commit mode and ends `COMMITTED — READY TO PUSH`. (2) The owner merges #400, then resumes B with `--to-pr`. (3) The resume switches (the `commit:` line exists), and the session prompt has `--base=sprint/demo`. (4) Item 5.6 runs the sheet against `origin/sprint/demo`, and its Needs you items cover the parent's files. Fix: in step 6, keep the stacked base when the local ref `refs/remotes/origin/$run_base` exists, also after the plan commit. Only Ship (Step 1) switches, and Ship runs after item 5.6. The resume switches only when the local ref is gone (then the pre-Ship phases cannot run on the stacked base at all). For that case, also say what item 5.6 does (accept the wider sheet scope and say so in the Timeline, or stop). Update the Decisions bullet, step 6 and the e2e cases: "merged after the plan commit, local ref still there → keeps `--base=auto/<PARENT>`, report unchanged"; "merged after the plan commit, local ref deleted → switches".

### Non-blocking concerns

- [Tests / feasibility] The "base: one write" selftest says "make the report folder read-only … (or the report a read-only file)". A read-only file does not make `writeAtomic()` fail: it writes `<file>.tmp-…` in the folder and renames it (`run-report.mjs:934-947`), and a rename replaces a read-only file when the folder is writable. Keep only the read-only folder. That is the existing pattern (`ship.selftest.mjs:290-291`, `chmodSync(folder, 0o555)` with a restore in `finally`). Restore the mode in `finally` too, or the `rmSync` of `repoTest` cleanup fails.
- [Contract] `ship.mjs base` prints `base: <Base or none>` with exit 0 (step 2). With a Final base line and no Base line (or an empty one), Ship takes `none` as `<base>`. The launcher reads "no Base line" as `BASE_BRANCH` (`auto-pipeline.sh:224`), and ship.mjs does not know that value. Exit 1 with `stack: the report has no Base line` (or exit 2) is safer than exit 0 with `base: none`.
- [Race] Step 3 builds the new text from the report text read at the start, before `ls-remote`, `gh` and `fetch` (seconds). The watcher re-reads after its awaits for this reason ("the report is read again after the awaits above", `watcher-stack.mjs` `moveOne`). Read the report again just before `switchedReport()` and `addTimeline()`, so a line written in between stays.
- [Tests / same test function] Step 9 adds the new resume cases to the launch test. That test then deletes the Final base line and expects ``The report's Base "auto/<PARENT>"`` (`test/bootstrap-project-stacked-base.test.mjs`, launch test, after the "parent branch is gone" check). After a successful switch, the report Base is `sprint/demo`, so this later check fails unless the test writes the stacked report again first. Say in step 9 that each case writes its own report (or use a separate test per case), and that the chain PID file of the live-chain case is removed afterwards.
- [Edge / local ref] The "keep the local ref" path depends on `refs/remotes/origin/auto/<parent>`. The documented next step after the parent merge, `--cleanup <parent>`, runs `git -C "$REPO" fetch --prune --quiet origin` (`auto-pipeline.sh:1517`), and that removes the ref. With blocking item 2 fixed this way, the common case "owner merged #400 and cleaned it up" stops a pre-commit resume. Name this in the Edge cases or the `NOTE:`/stop text (for example: "the parent's --cleanup pruned origin/auto/<parent>").
- [Wording] Step 6: "Exit 0 with another `stack:` value → keep today's stop text". `stack: kept` (the branch is visible to `ls-remote`, but the fetch failed) then prints "the branch is not on origin", which is wrong. Say "no connection or a fetch error" for that case, or run the fetch again once.
- [Docs] `AGENTS.md` (repo root) gets the new Ship row with `base`, but this repo's own `.claude/scripts/ship.mjs` gets `base` only at the owner's upgrade (step 14). Until then the table names a command that this repo's script refuses (`unknown command`). Say this in step 14, or change `AGENTS.md` at the upgrade.
- [Public repo] The Goal names a client repo's plan slug, parent branch and PR number (`20261211-224658-ruled-out-causes-open-checks-1151`, `auto/20261211-230941-repeat-link-web-472`, `#1245`). They do not name the client, but the plan goes to a public `main`. Consider "a web repo plan" with made-up numbers.

### Edge cases the plan should address

- A by-hand plan commit with no Timeline `commit:` line (blocking item 1). Without the fix, a valid run stops and tells the owner to run the plan again.
- A commit-mode run resumed in "to PR" mode after the parent merged (blocking item 2). Item 5.6 must not review the parent's code.
- The parent's `--cleanup` pruned the local ref `origin/auto/<parent>` before the stacked run's resume.
- A Final base line with no or an empty Base line: `base: none` must not become `<base>`.
- `ls-remote` succeeds but `git fetch origin <final>` fails in `ship.mjs base`. The plan says `fetch failed` and exit 2, and nothing is written. Add a selftest case: a Final base that is not on origin → exit 2, report unchanged.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (checked on the #373 branch, which is the same as `origin/main` for these files)
- [x] Reference implementation mirrored, deviations justified (`movedReport()` copy as `switchedReport()`, reason given)
- [x] Breaking changes for changed symbols listed (consumer search done: `prRules` in `test/bootstrap-project-run-base.test.mjs:21,126-129` stays valid, because `RUN_FINAL_BASE` is empty for an unstacked run; `test/ship-script.test.mjs:72-73` deepEqual covers only `ship.mjs merge` rules)
- [x] Wiring & registration matches the code (OPTIONS, `write_run_settings()` jq args, `RUN_BASE` set points at lines 1405, 1581 and 1819)
- [x] Scope stays inside the goal; no open decision is taken silently (owner option A of #375)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: no HTTP endpoint. The refusal, error and live-chain cases are listed.
- [x] Restart after dashboard changes respected (no `apps/dashboard/` change)
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (non-blocking: client slugs in the Goal)
- [x] Global rules affect every project respected (bootstrap templates only, generic text)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the bootstrap contract file is updated)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)`, `.claude/settings.json:38`; no deny rule matches)

```
Update the plan at .plans/20261217-234031-stacked-parent-merged-before-ship.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the plan-commit check of `ship.mjs base` not depend only on a Timeline `commit:` line. The by-hand commit paths of phase-document-commit.md item 6 (sub-items 1 to 3, after `ship.mjs commit` exit 1 or exit 2) commit with no `commit:` line, so a valid run stops with "merged before the plan commit: run the plan again". Preferred: also accept `git cat-file -e HEAD:.plans/done/<slug>.md` (the plan's move is in the one plan commit). Or add a step that makes the by-hand path write `commit: <sha> <subject>` with run-report.mjs, and add phase-document-commit.md to Affected files. Update the Decisions bullet, step 3, Contracts and the selftest list (add: no `commit:` line, but the done plan is committed → `stack: switched`). (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/phase-document-commit.md:47-53)
2. In step 6, keep the stacked base in the resume whenever the local ref `refs/remotes/origin/$run_base` exists, also after the plan commit. Only Ship Step 1 switches. Else a commit-mode run resumed in "to PR" mode runs item 5.6 with `--base origin/<final>`, and the decision sheet (merge-base diff) reviews the parent's unsquashed commits. Switch in the resume only when the local ref is gone, and say what item 5.6 does then. Update the Decisions bullet "The switch needs the plan commit" and the e2e resume cases (after the plan commit with the local ref → keeps `--base=auto/<PARENT>`; with the ref deleted → switches). (evidence: phase-document-commit.md:21-22,26; templates/modules/decision-sheet/dot-claude/skills/decision-sheet/SKILL.md:44)

SHOULD FIX:
1. In the "base: one write" selftest, remove "(or the report a read-only file)": a rename replaces a read-only file. Use only the read-only folder, with the mode restored in `finally`, as ship.selftest.mjs:290-291 does. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/run-report.mjs:934-947)
2. Make `ship.mjs base` refuse (exit 1 or 2) a report with a Final base line and no or an empty Base line, in place of exit 0 with `base: none`. (evidence: auto-pipeline.sh:224 reads no Base line as BASE_BRANCH, which ship.mjs does not know)
3. In step 3, read the report again just before `switchedReport()` and `addTimeline()`, after the ls-remote, gh and fetch calls. (evidence: apps/dashboard/features/watcher/watcher-stack.mjs moveOne, "the report is read again after the awaits above")
4. In step 9, say that each new resume case writes its own stacked report (or is its own test), because the later "no Final base" check of the launch test expects Base `auto/<PARENT>`. Also say that the live-chain case removes its chain PID file afterwards. (evidence: test/bootstrap-project-stacked-base.test.mjs, launch test)
5. In step 6, give `stack: kept` after a failed fetch its own text ("no connection or a fetch error"), not "the branch is not on origin". (evidence: auto-pipeline.sh:1550-1553)
6. In step 14, say that the root AGENTS.md Ship row names `base` before this repo's own .claude/scripts/ship.mjs has it (until the owner's upgrade). Or change that row at the upgrade. (evidence: AGENTS.md:112)
7. Replace the client repo's real slugs and PR number in the Goal with made-up values. (evidence: plan Goal "Real case" paragraph)

ADD THESE EDGE CASES:
- The parent's `--cleanup` ran `git fetch --prune` and removed origin/auto/<parent> before the stacked run's resume (auto-pipeline.sh:1517).
- A Final base line with no or an empty Base line.
- `git fetch origin <final>` fails in `ship.mjs base` → exit 2, report unchanged (selftest).

Do not change anything the validation did not flag.
```
