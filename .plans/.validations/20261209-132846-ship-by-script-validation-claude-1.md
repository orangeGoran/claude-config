**Validation round:** 1

## Plan validation: 20261209-132846-ship-by-script.md

**Verdict:** NEEDS REWORK

The plan is well grounded: every file, symbol, section and quoted sentence I checked exists as stated. Three blocking gaps remain, and each one gives wrong or broken run behaviour. The fixes are small and local, so the plan keeps its shape.
1. `case` finds "the plan's commit" against the local base branch.
2. `merge` lets the model merge any `origin/<ref>`.
3. The `commit` allow rule only exists in a CONFIG block that upgrades keep.

### Blocking issues

- [Edge cases / wrong result] `case` decides "the plan's commit" as "a non-merge commit in `<base>..HEAD`", where `<base>` is the local branch named by `--base` (plan line 52, Contracts line 77). The run branch starts from `origin/<base>`, not from the local branch (`skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:1132-1133`, `:1178` `worktree add … "$BASE_REF"`). When the local `main` is behind `origin/main`, `main..HEAD` lists the base's own non-merge commits. This happens after a PR merges on GitHub and before `git pull`, which is exactly when a `Waits for` plan starts. `case` then prints `after-commit` before any commit exists. Item 5.6 builds the sheet without `--fix` and writes `done`, and the Ship item stops on the uncommitted tree. Today's text (`templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:297-298`) lets the model judge by the subject ("lists the plan's commit"), so it can tell the commits apart; the script cannot. `preflight` (`origin/<base>..HEAD`) and Step 3 (`origin/<base>`) already use the remote ref, so `case` also disagrees with them. Fix: in `case`, use `git rev-list --no-merges origin/<base>..HEAD`, the same ref as `preflight` and Step 3. Add a self-test where local `main` is behind `origin/main` and the result is `before-commit`.
- [Access / no new git right] The "to PR" rule `Bash(node .claude/scripts/ship.mjs merge --report *)` (Step 4, plan line 136) leaves `--base` free. Today the overlay allows only `git fetch origin <BASE_BRANCH>` and `git merge --no-edit origin/<BASE_BRANCH>`, with the base pinned by jq (`templates/core/dot-claude/scripts/auto-pipeline.sh:297-298`). Through the script, the model can run `--base auto/<other-slug>` or any other remote branch, and the script fetches and merges it. That breaks the plan's own decision that "no mode gets a right that it does not have today" (plan line 49). Fix: build the rule with the base pinned, `"Bash(node .claude/scripts/ship.mjs merge --report * --base " + $b + ")"`. `parseArgs()` already refuses an option given twice (`run-report.mjs:661`), so a smuggled second `--base` in the `*` part fails. Assert the pinned form in `test/ship-script.test.mjs`. Alternatively, `merge` reads the base from a fixed source and takes no `--base`.
- [Wiring / upgrade path] The `commit` rule goes only into `runExtra`, which renders the `RUN_EXTRA_ALLOW=(…)` line of `auto-pipeline.sh` (plan lines 49, 100, 135). That line is inside the script's CONFIG block (`templates/core/dot-claude/scripts/auto-pipeline.sh:52-73`), and a re-render keeps an existing CONFIG block (`skills/bootstrap-project/references/contracts.md:274`: "A re-render keeps the CONFIG block of a script that already exists … `--reset-config` renders the block from the answers again"). Evidence: this repo's own `.claude/scripts/auto-pipeline.sh:71` `RUN_EXTRA_ALLOW` still lacks the `run-report.mjs` rule that #97 added to `runExtra`. `run-report` still works only because its rule is also in the shared list. After `/bootstrap-project --upgrade`, this repo and every upgraded project therefore have no `ship.mjs commit` rule. The headless run is denied at item 6. The skill text only handles "exit 1/exit 2" and not a denial, and the plan's After-measurement fails. Fix: put `Bash(node .claude/scripts/ship.mjs commit --report *)` in the fixed allow list of `write_run_settings()` (generic code, next to `"Bash(git add*)", "Bash(git commit*)"`, `auto-pipeline.sh:328-329`), which every mode has today. Optionally also keep it in `runExtra`. Add the `ship.mjs` calls to `run_commands()` (`auto-pipeline.sh:409-428`, as for `suite-mark` and `check-slot`), so the launch preflight catches a missing rule. Update Affected files, Wiring and the test that says "`RUN_EXTRA_ALLOW` … has … `commit`".

### Non-blocking concerns

- [Edge cases] "refused" is detected from git's text ("would be overwritten", `parseRefused(stderr)`). `git()` of `run-report.mjs:73-75` sets no locale, so a git that prints messages in another language gives no `refused:` files. `skill-5-ship` itself warns about this ("the text changes with the git version and the language", `templates/…/skill-5-ship/SKILL.md:29`). Suggestion: decide "refused" from the facts: a non-zero exit, no `MERGE_HEAD`, and HEAD unchanged. Run git with `LC_ALL=C` for the file list, or compute the list as the local changes ∩ `git diff --name-only HEAD...origin/<base>`.
- [Edge cases / safety] `commit` runs `git commit -m`, which commits the whole index. A left-out path that is already staged (for example `.env.local` staged by an earlier hand step) still ships, even though `case` prints it as `left out:`. Suggestion: `commit` refuses (exit 1) when a left-out path has a staged change (X column not ` `/`?`), or it uses `git commit -m <s> -- <paths>`. Add a self-test.
- [Reference implementation] The plan imports `statusPaths()` (plan lines 28, 87, 133), but `statusPaths()` returns only a sorted set of paths without the XY codes (`run-report.mjs:222-233`). The tree file needs `<XY> <path> <hash>`, so `ship.mjs` must parse `git status -z` itself. Say so, and drop `statusPaths` from the import list if it is not used.
- [Reference implementation] `CallError` is not exported by `run-report.mjs` (`run-report.mjs:70`). The `ship.mjs` own `CallError` will not match the errors that `checkReport()` throws. `run-report`'s fallback `String(e.stderr||'')||e.message` still prints the message, but name this in Step 1 so that the catch maps both to exit 2.
- [Discrepancy] Contracts (plan line 80) says the existing Timeline line `commit: …` keeps its shape. No template skill writes a `commit:` Timeline line today: grepping `templates/core/dot-claude/skills` for `` `commit: `` finds nothing. It is a new line. Say "new", and list it in the `references/contracts.md` section.
- [Steps clarity] Step 6 says "in both `MOD_DECISION_SHEET` branches: after the existing sub-items". In the template, only sub-item 1 sits in the IF/IFNOT blocks; sub-items 2 and 3 are shared (`skill-auto-pipeline/SKILL.md:319-327`). With the sheet module off, no `case` call runs before item 6 in "to PR" mode either. The text "in commit mode, run `ship.mjs case` first" then misses that path. Say exactly where the text goes, and "run `ship.mjs case` first when this session has no `case` output of the current tree". Keep the words "decision sheet" out of the IFNOT text (`test/bootstrap-project.test.mjs:1765`).
- [Steps clarity] Step 3 "After a merge that brought commits" (plan line 143): after `merge: conflicts`, the model makes the merge commit itself, so the `ship.mjs merge` output has no `merge commit:` line. State that, after conflicts, `<merge>` is the new HEAD and the earlier `both changed:` line (HEAD/MERGE_HEAD) stands. Keep the new sentence out of the ordered strings that `test/bootstrap-project.test.mjs:2540-2547` checks.
- [Edge cases] `merge` does not say what happens when `git fetch origin <base>` fails (network). Say "exit 2, nothing merged". The contract also does not cover a fast-forward (a branch with no own commit): `clean <sha>` would then name a non-merge HEAD. Refuse when `origin/<base>..HEAD` is empty, or print `merge: fast-forward`.
- [Edge cases] `preflight` facts are reused much later: `changelog entry:` at Step 3.5 and `pr:` at Step 6, after the merge and the Final-run fix commit, and maybe in a later session. Say that a new session, or a retry after a stop, runs `preflight` again instead of reusing the older output.
- [Edge cases] `--plan` is not checked. A value with `/` (for example `.validations/x.md`) would let one more `.plans/` path ship. Refuse a `--plan` that has a `/` or does not end in `.md`.
- [Wiring] `verify.mjs` `deny-overlay` (`skills/bootstrap-project/scripts/verify.mjs:147-151`) lists the overlay commands that no project deny rule may block. Add `node .claude/scripts/ship.mjs commit --report x.md` and `… merge --report x.md --base <base>`, so a project deny rule such as `Bash(node *)` shows up. Add the file to Affected files.
- [Tests] The test "the pilot parts are gone" scans every rendered `.claude/` file for `/<sha>\.\.HEAD/`, `/ship: checks done/` and `/\bpilot\b/i` (`test/bootstrap-project.test.mjs:4751-4757`). The header comment and the messages of `ship.mjs` must avoid these. Note it in Step 1.
- [Estimates vs measurements] The before table comes from "the one-liner of this lead chat" (plan line 35), which is not written down, so nobody can repeat it. Put the listing command in the plan, or in a script that the After measurement can reuse.
- [Scope / parent] Parent item 9 lists "push, `gh pr create`" as script work (`.plans/20261208-161147-pipeline-diet-3-parent.md:127`). The plan keeps them with the model and asks the owner (option A). That is allowed, but the PR body should repeat the question, so the parent's item text gets updated by the conductor.
- [Ordering] The parent's sprint order is "10, 8, 9" (`parent:124`). The plan waits only for plan 10. Plan 8 (#112) also edits `auto-pipeline.sh`. The owner rule "Waits-for only for real code dependencies" allows this, but name the expected `auto-pipeline.sh` text conflict with #112 (and #103) under Breaking changes or Context.

### Edge cases the plan should address

- Local `<base>` behind or ahead of `origin/<base>` in `case`: today this gives the wrong case (blocking 1).
- A left-out path that is already staged before `commit`: it ships with `git commit -m`.
- `merge` when the fetch fails, and when the merge would be a fast-forward.
- `merge` refused, with a git that prints messages in another language.
- A project that upgraded with a kept CONFIG block: `ship.mjs commit` has no rule (blocking 3).
- `--base` given twice, or a base that differs from `BASE_BRANCH` in "to PR" mode (blocking 2).
- A resume across sessions that reuses a stale `preflight` output (`pr:`, `changelog entry:`).
- The decision-sheet module off in "to PR" mode: item 6 has no earlier `case` output.
- Two `case` calls on the same tree give the same mark (the plan has this test). Also: staging a path changes its XY code, and so the mark. Document that `git add` by hand between `case` and `commit` gives `tree changed`.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated. Checked: `RUN_EXTRA_ALLOW`, `usageRows`, `allow` and `runExtra` in `render.mjs:498-706`; `pr_rules` in `auto-pipeline.sh:296-305`, with the quoted anchor `"Bash(git merge --abort)", "Bash(git rev-list*)",` at `:299`; the exports `git`, `checkReport`, `statusPaths`, `addTimeline` and `writeAtomic` of `run-report.mjs`; `## Run report lines` in `contracts.md:87`; the checklist row at `:23` and the "own command rows" line at `:78`; the `AGENTS.md.tmpl:120` phrase; the import in `compact-hooks.mjs:32`; `PLAN_RE` in `watch.mjs:7`; both run logs. One exception: the "existing `commit:` Timeline line" does not exist.
- [ ] Reference implementation mirrored, deviations justified. `statusPaths` lacks XY; `CallError` is not exported. Both are unstated.
- [x] Breaking changes for changed symbols listed (consumer search done). The "decision 3B" strings (`test/bootstrap-project.test.mjs:1736-1767`) stay true if the plan only adds text. The `/→ item [367] \(/` check and the sheet-off "decision sheet" check need care (see above).
- [ ] Wiring & registration matches the code. The `commit` rule only in the kept CONFIG block (blocking 3); `run_commands()` and `verify.mjs` are missing.
- [x] Scope stays inside the goal; no open decision is taken silently. The push/PR question is raised as an owner question.
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: not applicable (no endpoint). The CLI cases cover success, refusal and bad calls.
- [x] Restart after dashboard changes respected (no `apps/dashboard/` file).
- [x] No npm dependencies respected.
- [x] Public repo: no private data respected (made-up `acme-web`, `Ana Example`).
- [x] Global rules affect every project respected (templates only; the root CLAUDE.md is untouched).
- [x] Never stop processes by name respected.
- [x] Tests for logic changes respected (`ship.selftest.mjs`, `test/ship-script.test.mjs`).
- [x] Docs: current state only respected.
- [x] Contracts respected (no shared contract source).
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run. `node --test*`, `grep *`, `node .claude/scripts/changelog-validate.mjs*` and `node .claude/scripts/check-slot.mjs *` are in `.claude/settings.json` allow, and no deny rule matches. `.claude/settings.local.json` was not read.

```
Update the plan at .plans/20261209-132846-ship-by-script.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In `case`, take the plan's commit from `git rev-list --no-merges origin/<base>..HEAD` (the remote ref, as `preflight` and skill-5-ship Step 3 do), not from the local `<base>`. Change the Decision line and the Contracts line. Add a self-test where local `main` is behind `origin/main` and the result is `before-commit`. (evidence: templates/core/dot-claude/scripts/auto-pipeline.sh:1132-1133,1178; skill-auto-pipeline/SKILL.md:297-298; plan lines 52, 77)
2. Pin the base in the "to PR" rule: `"Bash(node .claude/scripts/ship.mjs merge --report * --base " + $b + ")"` in `pr_rules`, so `merge` cannot fetch or merge another remote branch. `parseArgs()` refuses a second `--base`. Assert the pinned rule in test/ship-script.test.mjs. (evidence: templates/core/dot-claude/scripts/auto-pipeline.sh:297-298; run-report.mjs:661; plan lines 49, 136)
3. Put `Bash(node .claude/scripts/ship.mjs commit --report *)` into the fixed allow list of `write_run_settings()` (next to `Bash(git add*)` / `Bash(git commit*)`), not only into `runExtra`/`RUN_EXTRA_ALLOW`: that line is in the CONFIG block, which an upgrade keeps. Add the ship.mjs calls to `run_commands()`, so the launch preflight checks them. Update Affected files, Wiring and the render test. (evidence: templates/core/dot-claude/scripts/auto-pipeline.sh:52-73,328-329,409-428; references/contracts.md:274; this repo's .claude/scripts/auto-pipeline.sh:71 lacks the run-report rule)

SHOULD FIX:
1. Decide `merge: refused` from the exit code, a missing MERGE_HEAD and an unchanged HEAD. Get the file list with LC_ALL=C or from git diffs, not from localized text. (evidence: run-report.mjs:73-75; skill-5-ship/SKILL.md:29)
2. Make `commit` refuse when a left-out path is already staged, or commit with `-- <paths>`. Add a self-test. (evidence: plan line 78)
3. State that `ship.mjs` parses `git status -z` itself for the XY codes (`statusPaths()` has none), and handle run-report's unexported `CallError` in the catch. (evidence: run-report.mjs:70,222-233)
4. Call the `commit: <sha> <subject> (<n> files)` Timeline line new, not existing. (evidence: no `commit:` line in templates/core/dot-claude/skills; plan line 80)
5. In Step 6, say exactly where the text goes (sub-items 2–3 are shared, not inside the IF/IFNOT blocks). Run `case` first whenever this session has no `case` output (also with the sheet module off in "to PR" mode). Keep "decision sheet" out of the IFNOT text. (evidence: skill-auto-pipeline/SKILL.md:317-327; test/bootstrap-project.test.mjs:1765)
6. In the Step 3 addition, say that after `merge: conflicts` the model's own merge commit is `<merge>`, and that the earlier `both changed:` line stands. Do not split the ordered strings of the test at test/bootstrap-project.test.mjs:2540-2547.
7. Specify `merge` on a failed fetch (exit 2, nothing merged) and on a fast-forward (refuse, or print `merge: fast-forward`).
8. Say that a new session or a retry runs `preflight` again before it uses `pr:` or `changelog entry:`.
9. Validate `--plan` (no `/`, ends in `.md`).
10. Add the ship.mjs commands to the `deny-overlay` list in skills/bootstrap-project/scripts/verify.mjs:147-151, and add the file to Affected files.
11. Note that ship.mjs text must not match the "pilot parts are gone" regexes (test/bootstrap-project.test.mjs:4751).
12. Write down the tool-call listing command of the before measurement, so the After measurement can repeat it. (evidence: plan line 35)
13. Name the expected auto-pipeline.sh text conflicts with #112 and #103. (evidence: parent plan line 124)

ADD THESE EDGE CASES:
- local <base> behind origin/<base> in `case`
- a left-out path already staged before `commit`
- `merge` with a failed fetch, and a fast-forward merge
- `merge` refused, with git messages in another language
- an upgraded project with a kept CONFIG block (no ship.mjs commit rule)
- a second or different `--base` in "to PR" mode
- a stale preflight output reused across sessions
- the decision-sheet module off, in "to PR" mode, at item 6
- a hand `git add` between `case` and `commit` (XY changes → tree changed)

Do not change anything the validation did not flag.
```
