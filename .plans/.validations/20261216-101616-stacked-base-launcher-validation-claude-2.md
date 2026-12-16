**Validation round:** 2

## Plan validation: 20261216-101616-stacked-base-launcher.md

**Verdict:** APPROVE WITH CHANGES

The round-1 fixes (F1 to F17 of `-validation-round-1.md`) landed. I found no regression in the other sections. One spec defect remains: `report_base_problem()` as written breaks old reports that have no Base line. There are also some smaller gaps: the gh call, the tests that check exact skill text, and the fork SKIP text.

### Blocking issues

- [Discrepancy / Breaking changes] Step 2 defines `report_base_problem()` ($1 = report) as "prints nothing when `base_problem` of the report Base gives nothing …; else prints the problem text". It never says what happens when the report has no `- **Base**:` line at all. `report_base()` prints nothing for such a report (auto-pipeline.sh:156-161), and `base_problem ""` prints a problem (auto-pipeline.sh:184-189). So an old report with no Base line now gets refused by the resume and by `--chat-rules`. Today the caller turns a missing line into `$BASE_BRANCH` before the check (auto-pipeline.sh:1313 and 1454: `[ -n "$run_base" ] || grep -q '^- \*\*Base\*\*:' … || run_base="$BASE_BRANCH"`). Only an empty line value gets refused (the test at test/bootstrap-project-run-base.test.mjs:500-504). This goes against the plan's own Breaking changes claim ("for a report with no stacked pair it gives the same text as today"). It also breaks the existing case "an old report keeps develop" (test/bootstrap-project-run-base.test.mjs:173). Fix: in step 2, state that `report_base_problem()` treats a missing Base line as `$BASE_BRANCH`, as lines 1313/1454 do today, and still refuses an empty value. Also state that the own-branch check of `stack_problem` takes the slug from `basename "$1" .md`. Add an S5 unit case: "a report with no Base line → no problem, landed `develop`".

### Non-blocking concerns

- [Discrepancy] Hard rules says "The launcher uses `gh` and `jq`, which `need_tools()` and the run rules already expect". `need_tools()` checks only `claude` and `jq` (auto-pipeline.sh:581-584), and the launcher calls `gh` nowhere today (it appears only in the allow-rule strings, auto-pipeline.sh:394-397). A missing `gh` still ends in the S4 "gh cannot read the PRs" SKIP, so nothing breaks. Suggestion: fix the sentence. Either add nothing to `need_tools()`, and say that a missing gh gives the S4 SKIP, or check `command -v gh` only when `STACK_SET=yes`.
- [Edge / correctness] S4 does not say which directory or repo `gh pr list` runs in. The launcher does not depend on the caller's current folder (`REPO` comes from the script path, and git calls use `git -C "$REPO"`). A launch by hand from another folder therefore makes gh read another repo or fail. Suggestion: mirror `lanes_problem()` (auto-pipeline.sh:666: `out="$(cd "$REPO" && node …)"`) and run `out="$(cd "$REPO" && gh pr list … 2>"$errfile")"`. Keep stderr apart from the JSON, so that a gh warning on stderr does not break the `jq` parse. Also use `if ! out=…` under `set -euo pipefail`.
- [Breaking changes, test text] Steps 8 and 9 rewrite skill sentences that existing tests check word for word, and the plan does not list these tests:
  - test/bootstrap-project-check-slots.test.mjs:272-273 checks the Batched suite item of `unit-suite.md`: `` `Test (full): batched — <base> (the dashboard runs the full suite on the tip of <base> after the merge)` ``.
  - :382 checks the Step 3 sentence of skill-5-ship ("One exception: unattended with `--report`, "Test (full)" runs as a batch on the tip of `<base>` after the merge …").
  - :221 and :289 and test/bootstrap-project-pipeline-skill.test.mjs:56 check the batched lines of `phase-verify.md`.
  - test/bootstrap-project-run-base.test.mjs:231 checks "A bare `<base>` that starts with `sprint/` becomes `origin/<base>`" of `decision-sheet/SKILL.md`. The Affected files list says that file gets "no test changes".
  Suggestion: tell steps 8 and 9 to add new sentences and to keep each existing sentence word for word. The other choice is to list these tests under Breaking changes and Affected files.
- [Template gap] S4 gives no SKIP text for a fork PR, but the Tests section needs "each with its exact SKIP line" for "a fork PR". Suggestion: define it, for example `SKIP: <slug> — the open PR of <branch> comes from a fork`.
- [Tests] The launch-skip cases that come after the gh check need a good gh answer first: "the branch is not on origin", "no pipeline skill", "the plan missing", "another blob" and "done on the branch". Otherwise the `has no open PR` SKIP comes first and the exact-line assertion is wrong. Suggestion: say in Tests that these cases use a fake gh that gives an open, non-fork PR on the plan base.
- [S1 consistency] Step 7's `isStackBase()` names "the same regex, `..` and `.lock` checks" but leaves out the own-branch rule. S1, S5 (the pair counts only when the Base passes `stack_problem()`) and step 10 include that rule. Suggestion: plan-lanes also refuses a report Base equal to `auto/<the report's own slug>`.
- [S6 placement] The `## Summary` template of skill-5-ship starts with the `<!-- changelog-entry: changelog.d/<file> -->` marker (skill-5-ship/SKILL.md:236-238, under `@@IF MOD_CHANGELOG@@`). "The first paragraph of `## Summary`" leaves it open whether the Stacked on line comes before or after that marker. I found no reader that needs the marker first. Suggestion: say "right after the changelog marker line (when there is one)".
- [Option parsing] A bare `--stack-on auto/x` (with a space and no `=`) falls into `*) PLANS+=` (auto-pipeline.sh:1532). It reads as the plans `--stack-on` and `auto/x`, which give "SKIP: plan not found" and no stacked run. This is safe, but it is easy to confuse. Suggestion: add `--stack-on)` → `REFUSED: --stack-on needs =auto/<slug>` to S3.
- [Step size] Step 4 holds the gh check, the fetch, four git checks and the base swap. It is longer than 2 to 5 minutes. Suggestion: split it into 4a (stack_problem and the gh check) and 4b (fetch, blob, done and swap).

### Edge cases the plan should address

- The gh answer has two entries (`--limit 2`). Example: a fork PR and the own PR from the same head, or two open own PRs from `auto/<p>` to different bases. Say which entry counts: take the non-fork PR whose base is the plan base, and SKIP when there is more than one such PR. Today it is not clear whether "comes from a fork" applies to any entry or to the first one.
- A project whose repo is not on GitHub, or whose `gh` default repo is an upstream (a clone with two remotes): gh reads the wrong repo or fails. The S4 SKIP covers the failure. Consider `gh pr list -R <owner/repo from origin>`, or name this limit in Context.
- The `stacked_pr` value goes into the report and, later, into the PR body. Check it against `^[0-9]+$` before you write it (the report is a contract file).
- An old report with no Base line: resume and `--chat-rules` keep `develop` (see the blocking item).

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (usage block lines 13-49 and `usage()` `2,49p` at :128; `report_base`, `base_problem`, `run_base_of`, `need_tools`; the sprint block at :1612-1637; report header at :1695; `--chat-rules` :1304-1320, `--status` :1345-1346, `--cleanup` :1420-1421, `--resume` :1452-1455; plan-lanes `isRunBase` :321 and report Base read :354-356; `runBase()` routes.mjs:402-410; unit-suite.md:28, phase-verify.md:19/47, phase-document-commit.md commit mode :57-82, skill-5-ship Step 3 :137-139 and Step 5 `## Summary` :236, decision-sheet Step 0 :24; docs sections exist; `need_tools()` does not check gh, see the concern above)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): the exact-text skill tests are not listed; the `report_base_problem` missing-line case is not handled
- [x] Wiring & registration matches the code (top-level Bash functions fit `pipelineBash()`'s `^name\(\) \{` cut; `runBase()` needs no new CTX key)
- [x] Scope stays inside the goal; no open decision is taken silently (parent: Open decisions none; D6, D7, D11, D13, D14 match)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: there is no HTTP endpoint; each launch path has success and SKIP cases, and each test fails without its step (option checks, gh skips, status/cleanup with `sprint/demo`, plan-lanes, runBase, rendered text)
- [x] Restart after dashboard changes respected (routes.mjs; step 15 Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source; new report lines go into contracts.md)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node .claude/scripts/check-slot.mjs *)` and `Bash(grep *)` in .claude/settings.json:25,38; no deny rule matches; the tests use test rows only)

Not verified: that `number,baseRefName,isCrossRepository` is a valid `gh pr list --json` field set. Under the limits of this review I ran no `gh`. From the gh documentation, all three are documented PullRequest JSON fields, and the repo uses `isCrossRepository` nowhere today. `gh pr list --json` with no fields prints the list of valid fields and would prove it.

```
Update the plan at .plans/20261216-101616-stacked-base-launcher.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 2, define report_base_problem() so that a report with no "- **Base**:" line reads as $BASE_BRANCH (no problem), as auto-pipeline.sh:1313 and :1454 do today, and an empty Base value is still refused; say that the own-branch check of stack_problem takes the slug from basename "$1" .md. Add the unit case "no Base line → no problem, landed develop" to the report_base_problem/report_landed_base test (evidence: auto-pipeline.sh:156-161, :184-189, :1313, :1454; test/bootstrap-project-run-base.test.mjs:173, :500-504).

SHOULD FIX:
1. Correct the Hard rules sentence: need_tools() checks only claude and jq, and the launcher calls gh nowhere today; say that a missing gh gives the S4 "gh cannot read the PRs" SKIP (or check gh only when STACK_SET=yes) (evidence: auto-pipeline.sh:581-584).
2. In S4 and step 4, run gh from the repo root as lanes_problem() does (out="$(cd "$REPO" && gh pr list ... 2>"$errfile")" inside "if ! ..."), with stderr kept apart from the JSON that jq reads (evidence: auto-pipeline.sh:666).
3. In steps 8 and 9, add the new sentences and keep the existing ones word for word, or list the tests that check them under Breaking changes and Affected files (evidence: test/bootstrap-project-check-slots.test.mjs:221, :272-273, :289, :382; test/bootstrap-project-pipeline-skill.test.mjs:56; test/bootstrap-project-run-base.test.mjs:231).
4. Give S4 an exact SKIP text for a fork PR, for example "SKIP: <slug> — the open PR of <branch> comes from a fork" (evidence: plan S4 and Tests "each with its exact SKIP line").
5. In Tests, say that the skip cases after the gh check (branch not on origin, no pipeline skill, plan missing, other blob, done) use a fake gh that gives an open non-fork PR on the plan base.
6. In step 7, add the own-branch rule to isStackBase() (a report Base equal to auto/<the report's own slug> is not a stacked base), as S1, S5 and step 10 say (evidence: plan-lanes.mjs:354-356).
7. In S6 and step 8, place the Stacked on line right after the changelog marker line of ## Summary, when there is one (evidence: skill-5-ship/SKILL.md:236-238).
8. Add a bare "--stack-on" (no "=") to S3 as a REFUSED case (evidence: auto-pipeline.sh:1532).
9. Split step 4 into two steps (stack_problem + gh check; fetch + skill/blob/done checks + base swap).

ADD THESE EDGE CASES:
- gh gives two PRs for the head (a fork plus own, or two own PRs to different bases): take the one non-fork PR on the plan base; SKIP when there is not exactly one.
- A repo with two remotes, or one that is not on GitHub: gh reads the wrong repo or fails (the S4 SKIP); consider gh -R <owner/repo of origin>, or name the limit in Context.
- Check stacked_pr against ^[0-9]+$ before it goes into the report.

Do not change anything the validation did not flag.
```
