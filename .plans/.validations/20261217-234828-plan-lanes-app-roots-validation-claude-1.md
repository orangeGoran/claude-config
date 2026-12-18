**Validation round:** 1

## Plan validation: 20261217-234828-plan-lanes-app-roots.md

**Verdict:** NEEDS REWORK

### Blocking issues

- [Template gaps / owner-only files] Steps 1 and 2 edit `.claude/bootstrap.json` and `.claude/scripts/plan-lanes.mjs` with no "(owner, by hand)" mark. A headless run cannot do these edits. — `.claude/skills/skill-1-plan/SKILL.md:128` ("A headless run cannot write `.claude/` or `.vscode/` (Claude Code protects them). A step that changes them is marked "(owner, by hand)" and is not part of the run."); `.claude/scripts/codex-step.mjs:65` (`PROTECTED = ['.claude', '.vscode', '.codex']`) and `docs/plans-dashboard.md:514` (a Codex implement step with an edit under `.claude/` ends as `FAILED: implement`). — The precedent in the plan does not hold. `.plans/done/20261212-050000-dashboard-feature-folders-base.md` was not a pipeline run: commit 8bd16c38 adds the plan straight into `.plans/done/` and has no run report in `.plans/auto-runs/`, so it was a hand or chat commit. Every pipeline plan that changed this repo's `.claude/scripts/plan-lanes.mjs` marked the step as owner work: `.plans/done/20261127-224222-plan-lanes-waiting-state.md:88,115`, `.plans/done/20261122-152506-move-apps-out-of-scripts.md:61,85` ("A headless run cannot write `.claude/`"), `.plans/done/20261210-140356-lane-rules-and-check.md:136`. — The run stops at step 1 (Claude) or fails the implement step (Codex). Unit test 1 then fails, because it reads the repo's own `.claude` files. — Fix: make steps 1–2 a step 0 "(owner, by hand, before launch)" on `main`, as move-apps-out-of-scripts step 0 does. The worktree comes from `origin/main`, so test 1 then passes in the run. Mark both items in **Affected files** "(owner, by hand, step 0)". Change the decision "The run edits ... directly" to match. The lead cannot edit `.claude/` and `dash push` takes only `.plans/` files, so this needs the owner (or an owner-approved interactive chat in the main checkout). Add it under `## Questions for the owner`, because it conflicts with the conductor's "never launch by hand" flow. A second option: the owner applies the whole small change by hand (it is 2 config lines, 1 AGENTS.md row and the test), and the plan is not launched.
- [Commands / allow rules] How to verify line 2, `node .claude/scripts/plan-lanes.mjs --json`, has no allow rule. — `.claude/settings.json:4-53` has no `plan-lanes` rule. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:82`) has none either. The fixed rules of `write_run_settings()` (`auto-pipeline.sh:543-554`) have none. It is also not a row of the AGENTS.md Commands table. — The run stops as BLOCKED, or the command is denied, when it reaches this line. — Fix: remove it from How to verify (unit test 1 and test 2 cover the behaviour). Or move it to an owner check after the merge ("owner, in the main checkout: `node .claude/scripts/plan-lanes.mjs --json` shows `20261216-232519-worker-job-status-page` outside `excluded`").
- [Commands / allow rules] Step 1 runs `node -e "JSON.parse(require('fs').readFileSync('.claude/bootstrap.json','utf8'))"`. No allow rule matches it (same evidence as above), and AGENTS.md has no such row. — Plans may not invent a command (AGENTS.md "Commands": "never invent one"). — Fix: remove the command. Unit test 1 already parses `.claude/bootstrap.json` with JSON.parse, so a broken file fails that test.

### Non-blocking concerns

- [Discrepancy] The decision "the order follows the AGENTS.md Layout table" is wrong. In `AGENTS.md` the `apps/ab-test/` row comes before `apps/plans-mac/` (after `apps/scout/`). The plan puts `apps/ab-test/` after `apps/plans-mac/` in both config lists, and step 3 puts `apps/test-worker/` right after the `apps/ab-test/` row (also before `apps/plans-mac/`). The order is harmless, because the AGENTS.md Layout table already differs from `layout.folders`: it has the `core/` and `bin/` rows and other text for `apps/dashboard/`. But the stated reason is not true. — Suggestion: write the real reason ("render.mjs keeps the order of `layout.folders`, `skills/bootstrap-project/scripts/render.mjs:900`; the order in AGENTS.md does not matter"), or put both config entries after `apps/scout/`, as AGENTS.md has them.
- [Edge case / renderHash] A hand edit of `bootstrap.json` changes the answers but keeps `"renderHash": "2c763c887cf53d7c"` (`.claude/bootstrap.json:268`). `skills/bootstrap-project/SKILL.md:22` and `references/contracts.md:294` say: "After a hand edit of `bootstrap.json` whose effect is already in the repo files, run `render.mjs <repo> --rehash` in the same commit, or the dashboard shows "bootstrap update" again." — Suggestion: add `node skills/bootstrap-project/scripts/render.mjs . --rehash` to the owner step 0. Run it only when `render.mjs --status` says the saved hash was current, because a rehash must not hide an open template update. Or say why it is not needed. Not verified: whether the current hash is current (`--status` was not run).
- [Tests] Test 2 ("places a plan that names only a new file under a layout folder") renders the generic template. It passes with or without this plan's change, so it cannot fail when the work is wrong. The plan half says this in the "Decisions" section. It is useful as a guard of the render-to-roots path, but only test 1 proves the fix. — Suggestion: say so in **Tests**.
- [Tests] Test 2 asserts "the plan is in `plans` (not in `excluded`)". `result.plans` holds every plan, excluded ones too (`.claude/scripts/plan-lanes.mjs:543,722`; `excluded` is computed at line 597). So the "in `plans`" part always passes. — Suggestion: assert it is absent from `excluded` and that `planOf(out,'ana-worker-page').hardFileCount === 1`, or that it is in `recommendedBatch`.
- [Tests] Test 1 parsing: the regex `^const FOOTPRINT_ROOTS = (.*);$` needs the `m` flag, because the line is line 42 of a multi-line file. Single-to-double quote replacement + JSON.parse works for today's values: `render.mjs:125` `jsList` emits `'x'` with no inner quote for these paths. The plan should name the `m` flag. It should also read the files and run `git ls-files apps` from the repo root, resolved from `import.meta.url` (as `test/bootstrap-project-helpers.mjs:12` resolves `SKILL`), not from the cwd. `test/bootstrap-project-run-rules.test.mjs:238` already matches this line with `/^const FOOTPRINT_ROOTS = .*$/m`, which is a pattern to mirror.
- [Reference implementation] The plan says that the feature-folders commit is "the same repo pattern" for a run. It is a pattern for the content of the change, not for who may write `.claude/` (see Blocking 1). The Reference implementation section should say this.

### Edge cases the plan should address

- Codex as the implement engine: `codex-step.mjs` refuses any changed path under `.claude/` (status `FAILED: implement`). This holds even if a Claude session could write there.
- The order of the two merges: the worker page plan waits for this plan's merge. If the `.claude` edits land by hand on `main` before the launch, plan-lanes places the worker plan at once. The `Waits for:` line then waits for the PR of this plan (AGENTS.md row and test) only. State which event is the real gate.
- A future app folder (`apps/<new>/`): test 1 fails then with the missing folder named. Say in the plan that this is intended, so the next plan that adds an app also adds its root.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (the paths, the counts of 23 and 16 files, `render.mjs:897-900`, the `jsList` format and the helpers are correct; the AGENTS.md order claim and the precedent claim are not)
- [ ] Reference implementation mirrored, deviations justified (the precedent was not a headless run)
- [x] Breaking changes for changed symbols listed (consumer search done: `FOOTPRINT_ROOTS` is used only in plan-lanes, the template and `test/bootstrap-project-run-rules.test.mjs:238`, which rewrites a rendered copy and is not affected)
- [x] Wiring & registration matches the code (`package.json:10` test glob includes `test/*.test.mjs`)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (no endpoint)
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (no template or root CLAUDE.md change)
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (`layout.folders[]` keeps `{path, what}`)
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the check-slot lines are allowed by `.claude/settings.json:38` and `RUN_EXTRA_ALLOW`; the plan-lanes line and the step 1 `node -e` line have no rule)

```
Update the plan at .plans/20261217-234828-plan-lanes-app-roots.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Move the edits of .claude/bootstrap.json and .claude/scripts/plan-lanes.mjs (steps 1-2) into a step 0 marked "(owner, by hand, before launch)" on main, as .plans/done/20261122-152506-move-apps-out-of-scripts.md step 0 does. Mark both Affected files items "(owner, by hand, step 0)". Replace the decision "The run edits ... directly": a headless run cannot write .claude/ (.claude/skills/skill-1-plan/SKILL.md:128), a Codex implement step fails on it (.claude/scripts/codex-step.mjs:65, docs/plans-dashboard.md:514), and the cited precedent (commit 8bd16c38) was a hand commit with no run report. The lead cannot edit .claude/ and dash push takes only .plans/ files, so add a bullet under ## Questions for the owner: A (recommended) the owner commits the two .claude edits on main before the launch, then the run does the AGENTS.md row, the test and the changelog; B the owner applies the whole small change by hand and the plan is not launched.
2. Remove `node .claude/scripts/plan-lanes.mjs --json` from How to verify. It has no allow rule (.claude/settings.json:4-53, .claude/scripts/auto-pipeline.sh:82 and 543-554). Put it as an owner check after the merge in the main checkout if you want to keep it.
3. Remove the `node -e "JSON.parse(...)"` command from step 1. It has no allow rule and no Commands row. Unit test 1 already parses .claude/bootstrap.json.

SHOULD FIX:
1. Fix the order reason: AGENTS.md has the apps/ab-test/ row before apps/plans-mac/. Either put both new config entries after apps/scout/, or give the real reason (render.mjs:900 keeps the order of layout.folders; the AGENTS.md order does not matter) (evidence: AGENTS.md Layout table).
2. Add `node skills/bootstrap-project/scripts/render.mjs . --rehash` to the owner step 0, only when `render.mjs . --status` shows the saved hash was current. Or say why it is not needed (evidence: skills/bootstrap-project/SKILL.md:22, .claude/bootstrap.json:268).
3. In test 2, assert that the plan is absent from `excluded` and has hardFileCount 1, not "in plans": `plans` lists every plan (.claude/scripts/plan-lanes.mjs:543,597,722). Say that test 2 guards the render path and does not fail without the fix; test 1 is the fix test.
4. In test 1, name the `m` flag of the FOOTPRINT_ROOTS regex, and resolve the repo root from import.meta.url for the file reads and `git ls-files apps` (mirror test/bootstrap-project-run-rules.test.mjs:238 and test/bootstrap-project-helpers.mjs:12).

ADD THESE EDGE CASES:
- Codex as the implement engine refuses any .claude/ change (FAILED: implement).
- Which event releases the worker page plan: the hand commit of the .claude edits on main, or the merge of this plan's PR.
- A future apps/<new>/ folder makes test 1 fail with the folder named (intended).

Do not change anything the validation did not flag.
```
