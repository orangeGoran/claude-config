**Validation round:** 4

## Plan validation: 20261207-205558-plan-base-drives-run.md

**Verdict:** APPROVE WITH CHANGES

All 12 round-3 fixes are correct against today's main: the paths, line numbers, functions and quoted text hold. One gap is left. The list of old test assertions in step 11 does not include the four assertions that the round-3 fixes F1 and F2 now break. The other findings are small.

### Blocking issues

- [Tests / Breaking changes] Step 11 does not list four existing assertions that the plan's own steps 3 and 9 (the round-3 fixes F1 and F2) break. The rest of step 11 is correct.
  - `test/bootstrap-project-fresh-sessions.test.mjs:325` asserts `run_suite_between()` holds `--base "origin/$BASE_BRANCH" --version-file "package.json"`, and `:338` asserts `--base "origin/$BASE_BRANCH" )`. Step 3 changes both to `origin/${RUN_BASE:-$BASE_BRANCH}`.
  - `test/bootstrap-project-pipeline-skill.test.mjs:135` asserts that the joined pipeline text (`pipelineOf()`, item 5) holds `'git log --format=%s <base>..HEAD'`. Step 9 changes both lines (`phase-document-commit.md:21,22`) to `origin/<base>..HEAD`, so the substring is gone.
  - `test/bootstrap-project.test.mjs:717` asserts that `phase-verify.md` holds ``invoke `/skill-4-verify <plan-file> --unattended`, plus each engine option that the run got``. Step 9 adds `--base origin/<base>` inside the backticks, so the substring is gone.

  Why it breaks: the plan's own How to verify line `node --test test/bootstrap-project.test.mjs` and the full suite fail until these lines change. The suggested search `grep -rn 'BASE_BRANCH\|Base: develop' test/` finds 325 and 338, but not 135 or 717. Affected files does not name them either.

  Fix: add the four lines to step 11 with their new text. Add `test/bootstrap-project-fresh-sessions.test.mjs` (it is listed already) and the two others (listed already) with these line numbers. Widen the search to `grep -rn 'BASE_BRANCH\|Base: develop\|<base>\.\.HEAD\|skill-4-verify <plan-file> --unattended' test/`.

### Non-blocking concerns

- [Edge case / plan-lanes] Step 6 adds a rule: a done file on a base marks its slug shipped only when that base is `baseOf(slug)`. Plan headers keep their raw value. Six done plans in this repo have headers like `- **Base**: main (stacked on split/features-4, …)` and `- **Base**: split/page-lane-4 (PR #181), then main after #181 merges` (`.plans/done/20261212-0[5-9]*`, `20261212-1[0-2]*`). With no report, `baseOf()` gives that raw text. So a done file on `main` no longer marks those plans shipped, which is a change from today. Suggestion: pass the plan header value through the same D2 check as the report value (bad → `BASE`). Then plan-lanes, the launcher and the dashboard all treat a bad Base line the same way.
- [Breaking changes] The search in Breaking changes looks only at the templates. Hand-written plans in this repo have used Base lines with more text after the branch (see the item above). All of them are in `.plans/done/` today, so nothing breaks now. Say that such a line is now refused, and consider one sentence in the `skill-1-plan` template (`- **Base**: @@BASE_BRANCH@@` at `templates/core/dot-claude/skills/skill-1-plan/SKILL.md:149`): "only the base branch or `sprint/<name>`, no other text".
- [Steps / order] For `--resume`, step 5 says "set `RUN_BASE`" but does not say where. In the resume, `write_run_settings` runs at `auto-pipeline.sh:1446`, long before the `start_session` lines at :1472–1473. If `RUN_BASE` is set after :1446, the resume's PR rules name `develop`, and the e2e test still passes, because it checks only `--base=sprint/demo`. Fix: write "before `write_run_settings` (`auto-pipeline.sh:1446`)". In the resume e2e case, also assert that the settings hold `git merge --no-edit origin/sprint/demo`.
- [Stale context] Step 6 says "`plan-lanes.mjs` has uncommitted edits of the `fleet-new-wave-wait` plan in the main checkout". Today's `git status` does not show `plan-lanes.mjs` as modified. Remove the sentence, or check it again first.
- [Harness] The repo has no full-launch test of `auto-pipeline.sh` today: no test in `test/` passes `--to-pr`, `--full` or `--stop-at-verify` to a real launch. So the new e2e test must also meet the launch preflight:
  - `need_tools` needs `claude` (the fake) and `jq`.
  - `check_run_permissions` needs the rendered `.claude/settings.json` to have allow rules for `run_commands()` (:480–503).
  - `lanes_problem` runs `plan-lanes.mjs` in the repo.
  - `ENV_FILES` of the example answers gives only a WARNING.

  Suggestion: name these in Harness constraints, and add the `HAS_JQ`/`NO_JQ` skip of `test/bootstrap-project-helpers.mjs:56-57` to the test.
- [Docs] `docs/plans-dashboard.md:890` ("Sprints run on the base branch only.") is in the Sprints part, after the sprint-file headings at :799–818. The replacement in step 12 fits there. No change needed; this only confirms it.

### Edge cases the plan should address

- `origin/sprint/<name>` is stale after the PR merges on GitHub. The `--status` fallback and the `--cleanup` landed lookup read `origin/<report base>`, but nothing fetches a sprint branch after the launch. `--cleanup` fetches (`auto-pipeline.sh:1396`) only after its lookup at :1391, and the dashboard watcher fetches only `pipelineBase()` (`features/watcher/watcher.mjs:153-155`). So a sprint run reads "not landed" until something fetches. Suggestion: in `--cleanup`, run `git fetch --quiet origin <report base>` (base checked by `base_problem`) before the lookup, or name the limit in the doc line.
- A stale local `sprint/<name>` branch in the main checkout. The new `/decision-sheet` rule takes a bare `--base` as it is when `git rev-parse --verify` resolves it, so an old local `sprint/demo` beats `origin/sprint/demo`. This only matters for `/skill-5-ship` and `/skill-6-finish`, which pass a bare base. Consider preferring `origin/<base>` when it exists.
- After a sprint run merges into `sprint/<name>`, the plan file on `main` stays in `.plans/`, not in `done/`, until the merge-back (3d-4). The launcher refuses a second launch ("done on origin/sprint/<name> already"). Name in Context that the dashboard's own plan list may still show it as ready until 3d-4, so the owner is not surprised.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`auto-pipeline.sh` :329–332, :901, :904, :1017, :1106, :1109, :1146, :1446, :1472–1473, :1561–1565, :1620–1637, :1684, :1695; `phase-verify.md:7`, `phase-document-commit.md:21,22,26`, `unit-suite.md:71`; `skill-4-verify/SKILL.md:39,68,174,189,192`; `skill-3-test/SKILL.md:27,69`; `changelog-entry/SKILL.md:20,22,85,92`; `routes.mjs:12,17,397-410` (602 lines); `routes-github.test.mjs:22,49,64-72`; `features.test.mjs:149`; `SPRINT_NAME_RE` at `sprints.mjs:6`; `planBase` in CTX at `server.mjs:504`; `contracts.md:17`)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done): four test assertions are missing (blocking item)
- [x] Wiring & registration matches the code (`'planBase'` in CTX, added to `GITHUB_NEEDS`; `KNOWN_USES` pair for `sprints` exists)
- [x] Scope stays inside the goal; no open decision is taken silently (3d-2 2A decision cited correctly; 3d-3/3d-4 left open)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `/api/local` no-PR case covered)
- [x] Restart after dashboard changes respected (Open items in step 14)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (`sprint/demo`, `Ana Example`)
- [x] Global rules affect every project respected (templates keep today's behavior without `--base` or a Base line)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no shared contract source; the sprint pattern is checked against `SPRINT_NAME_RE` by a test)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`Bash(node --test*)` and `Bash(node .claude/scripts/check-slot.mjs *)` in `.claude/settings.json` allow; no deny rule matches)

```
Update the plan at .plans/20261207-205558-plan-base-drives-run.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 11, add the existing assertions that steps 3 and 9 break, with their new text: test/bootstrap-project-fresh-sessions.test.mjs:325 and :338 (run_suite_between `--base "origin/$BASE_BRANCH"` becomes `--base "origin/${RUN_BASE:-$BASE_BRANCH}"`); test/bootstrap-project-pipeline-skill.test.mjs:135 ('git log --format=%s <base>..HEAD' becomes 'git log --format=%s origin/<base>..HEAD'); test/bootstrap-project.test.mjs:717 (the phase-verify text becomes "invoke `/skill-4-verify <plan-file> --unattended --base origin/<base>`, plus each engine option that the run got"). Widen the search line to `grep -rn 'BASE_BRANCH\|Base: develop\|<base>\.\.HEAD\|skill-4-verify <plan-file> --unattended' test/`. (evidence: test/bootstrap-project-fresh-sessions.test.mjs:325,338; test/bootstrap-project-pipeline-skill.test.mjs:135; test/bootstrap-project.test.mjs:717)

SHOULD FIX:
1. Step 6: pass the plan header Base value through the same check as the report value (BASE or sprint/<name>, else BASE) before it sets baseOf(slug), so a done plan with a free-text header (for example "main (stacked on …)") is still marked shipped by its done file on BASE. Add one plan-lanes test for it. (evidence: .plans/done/20261212-050000-dashboard-feature-folders-base.md header; plan-lanes.mjs:318,390-402)
2. Step 5: say that the resume sets RUN_BASE before its write_run_settings call (auto-pipeline.sh:1446), and in the resume e2e case also assert that the run settings hold `git merge --no-edit origin/sprint/demo`. (evidence: auto-pipeline.sh:1446,1472-1473)
3. Breaking changes: say that a hand-written Base line with more text after the branch is now refused (all such plans in this repo are done), and consider one line in the skill-1-plan template that says the Base line holds only the base branch or sprint/<name>. (evidence: skills/bootstrap-project/templates/core/dot-claude/skills/skill-1-plan/SKILL.md:149)
4. Step 6: remove or re-check the sentence about uncommitted fleet-new-wave-wait edits in plan-lanes.mjs; git status shows none today.
5. Harness constraints: name what the first full-launch test must meet (need_tools: fake claude and jq; check_run_permissions against the rendered settings.json; lanes_problem; ENV_FILES gives only a warning), and skip the test without jq (HAS_JQ / NO_JQ of test/bootstrap-project-helpers.mjs:56-57). (evidence: auto-pipeline.sh:480-503,520-547,550-561)

ADD THESE EDGE CASES:
- origin/sprint/<name> is stale after the PR merges on GitHub: --cleanup looks up "landed" (auto-pipeline.sh:1391) before its fetch (:1396), and the watcher fetches only the base branch. Fetch origin <report base> before the lookup, or name the limit.
- A stale local sprint/<name> branch wins over origin/sprint/<name> in the /decision-sheet bare-base rule (callers /skill-5-ship and /skill-6-finish).
- After a sprint run merges into sprint/<name>, the plan on main stays in .plans/ until 3d-4; the launcher refuses a relaunch, but say in Context that the dashboard may still list it as ready.

Do not change anything the validation did not flag.
```
