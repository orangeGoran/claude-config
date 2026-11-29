**Validation round:** 2

## Plan validation: 20261129-085805-pipeline-permission-gaps.md

**Verdict:** APPROVE WITH CHANGES

The round 1 rework holds up. The exact `auto/<slug>` push rules match only the push forms the skills type. `rule_matches()` and `verify.mjs` `glob()` treat a pattern with no `*` as an exact text. No new rule ends in `:*`. The `chatRules()` gate fails closed. There is no base-branch write, no force push and no broad `Bash(*)`. One gap remains: the new `git grep -O` deny can be bypassed in three ways, so the new shared `Bash(git grep*)` allow can still start any program.

### Blocking issues

- [Security / rule semantics] The deny rule `Bash(git grep*-O*)` does not close the program-start option that the new shared `Bash(git grep*)` allow opens. — Evidence: plan:45, plan:60, plan:151 (Step 2); `rule_matches()` auto-pipeline.sh:275-287 (`*` = any text, case-sensitive); `submoduleAllow()` render.mjs:336 (already gives `Bash(git -C <submodule> grep*)`); plan Step 3 (plan:152) adds `Bash(git -C <abs path> grep*)` for every root. — Three texts get past the four deny rules but still match an allow rule. (1) `git -C /home/ana/work/acme-web grep -O vim x` does not start with `git grep`, so `git grep*-O*` does not match it. It does match the new `Bash(git -C <root> grep*)` and the existing submodule rule. (2) Short options can be joined: `git grep -iOvim x` holds `-iO`, not `-O`. git parses `-i` and then `-O` with the value `vim`. (3) Long options can be shortened: `git grep --open=vim x` runs the same option, and `--open-files-in-pager` does not match it. gitcli says that commands with the parse-options parser take a unique prefix of a long option. `builtin/grep.c` does not set `KEEP_UNKNOWN`. That is from my knowledge of git; I did not run git to check it. The plan's own reason for row 16 is "options … that start a program", so the allow that the plan adds keeps that hole open. — Fix: replace `Bash(git grep*-O*)` and `Bash(git *--open-files-in-pager*)` with rules that cover the `-C` form, joined short options and shortened long options. One option is `Bash(git *grep*O*)` (it also refuses a pattern with a capital O; that fails closed, so say it in Breaking changes) plus `Bash(git *grep*--op*)`. The other option is to drop the shared `Bash(git grep*)` and send the skills to the Grep tool. Add negative tests for `git -C /p grep -O vim x`, `git grep -iOvim x` and `git grep --open=vim x` (each must match a deny rule, exit 0). Update Evidence row 16, Step 2, Step 12, the lesson text and the Open items check (`git grep -O cat x`).

### Non-blocking concerns

- [Breaking changes] `Bash(git *--output*)` now goes to `--disallowedTools` in headless runs. It refuses `git commit -m "fix(pipeline): pass --output-format stream-json"`, and this repo's own scripts use `--output-format` (auto-pipeline.sh:455, :489, upgrade-run.mjs:274). The commit of a plan about such a flag (skill-auto-pipeline SKILL.md:162 `git commit -m "<type>(<scope>): <what the plan does>"`) is then refused, and the run can stop as BLOCKED. — Breaking changes (plan:146) names only "a git command with `--output` anywhere". Name the commit-message case. Better: limit the rule to the verbs that take the option (`Bash(git log*--output*)`, `Bash(git diff*--output*)`, `Bash(git show*--output*)`, and `-C` forms such as `Bash(git -C *--output*)`). Add a test that `git commit -m "x --output-format y"` passes (or that it is refused, written as a known trade-off).
- [Tests / env leak] `pipelineBash()` passes `process.env` through (test/bootstrap-project.test.mjs:122). `runLauncher()` gives `DASH_LOCAL_REPOS` to every pipeline run, and its `claude` session and `npm test` get the same env. So when this repo runs as a dashboard pipeline run, the "With no `DASH_LOCAL_REPOS`, no line names `acme-api`" case (plan:175) sees the run's real value. — Start that body with `unset DASH_LOCAL_REPOS`, as diet 2 does for `DASH_RELATED_REPOS` (cross-repo plan:257).
- [Tests / feasibility] The run-settings test and the kept-CONFIG test (plan:177-178) run `write_run_settings` under `set -u`. They must set `REPO` (it is outside the CONFIG slice: auto-pipeline.sh:38 vs test:120) and list every function of the derived loop (`real_read_rules`, `home_bash_rules`, `local_git_rules`, `browser_port_rules`). They must also make the `<dir>/work/acme-web` and `<dir>/work/worktrees/acme-web/x` folders themselves (`local_git_rules` adds `$1` only when it is a folder). The kept-CONFIG test text names none of this.
- [Tests / signal] In the kept-CONFIG test, `bootstrapRepo(webUi)` already renders the new template, so the `--upgrade --apply` step changes nothing: the file has status `config`, and render.mjs:969-977 writes the same content. The test proves "the rules do not come from `RUN_EXTRA_ALLOW`", which is the real point, but the upgrade step is decoration. Say that, or drop the upgrade step.
- [Tests for logic changes] The `chatStart()` wiring (overlay merge, `--disallowedTools` before `--allowedTools`) has no test (plan:200). A `dashboard.test.mjs` case looks possible and could fail when the wiring is wrong. It needs a pipeline project with a worktree folder at `worktrees/<name>/<slug>`, a transcript in the fake HOME for that path (as the test does for `ses-mine`, dashboard.test.mjs:733), a `<slug>-settings.json` with the exact push rule, and a `settings.json` deny. The case then checks that `spawns()` holds `--disallowedTools … --allowedTools … Bash(git push origin auto/<slug>)`. Consider adding it, or write why it is not possible.
- [Consistency] Evidence row 13 (plan:57) says the main checkout gets "only git reads … (committed history and status)". But Step 3 gives `$REPO` also `diff*`, `grep*`, `ls-files*` and `show*`, and these read the working tree and the index, so they show the owner's uncommitted work. That is the reason row 13 gives for refusing a Read. — Remove `diff`, `grep` and `ls-files` from the verbs for `$REPO`, or change the row 13 text.
- [Consistency] Evidence row 4 (plan:48) lists 10 verbs. Step 3 (plan:152) also adds `rev-list` and `cat-file`. Make the two lists the same.
- [Parent contradiction] Parent entry 5 (parent:175-176) still says "four push guards in its deny list", "`git merge --ff-only origin/auto/*`" and "`runOverlay()`". It lists `apps/dashboard/test/dashboard.test.mjs` and does not list `run-rules.mjs`, `run-rules.test.mjs` or `watcher.test.mjs`. The reworked plan contradicts that text. — Update the parent entry in the planning loop (not in the run).
- [Claude Code semantics, not verified] These are not proved by `npm test`, and the plan names them in Harness constraints: Claude Code reads a rule with no `*` as an exact match; it reads a middle `*` in a deny rule as any text; `--disallowedTools` takes the rule words the way `--allowedTools` does. One more risk: the model writes `git push -u origin auto/<slug> 2>&1`. That text does not match the exact rule. Lesson 4 refuses redirection in headless runs, but a chat can prompt. Add this text to the Open items check.

### Edge cases the plan should address

- `git -C <root> grep -O …`, `git grep -iO…`, `git grep --open=…`: see the blocking item.
- A "to PR" run whose PR was merged and whose remote branch was deleted, but whose worktree is still there (no `--cleanup` yet). A plan chat can then `git push origin auto/<slug>` with no prompt and make the deleted branch again. Write it as accepted, or make `chatRules()` also check that the report is not merged.
- A commit message or a `git log --grep` pattern that holds `--output` or `--ext-diff` (see Non-blocking).
- The test env already holds `DASH_LOCAL_REPOS` (a pipeline run of this repo).
- A group project whose root is a symlink or ends with `/`. `-d` accepts it, and the rule then names the spelling from the registry. When the session types the real path, the rule does not match. This is a small gap; name it or make the path canonical with `cd … && pwd -P`, as `real_read_rules()` does.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`repoAllowRules` server.mjs:2722, `chatStart` :3171-3195, `runLauncher` :780-805, `resolveProject().group` :207, `write_run_settings` auto-pipeline.sh:224-248, `rule_matches` :275-287, `start_session` :467-499, call sites :625, :696, :740, `usage()` :91, `verify.mjs` overlay :145-149, docs "Permissions" bullet :282, "Environment" :421, `contracts.md` submodule bullet :165, last lesson 30)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `repoAllowRules` has one caller; there is no other `origin auto/*` consumer in test/, apps/, scripts, references or docs). The commit-message case is missing (Non-blocking)
- [x] Wiring & registration matches the code
- [ ] Scope stays inside the goal; no open decision is taken silently (scope is fine; parent entry 5 text is stale)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope: N/A (no endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (a grep of the plan for private names and home paths found none)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected (the `chatStart()` wiring is not tested; env leak in one case)
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists in `.claude/scripts/`; `npm test` picks up `apps/*/test/*.test.mjs`)

```
Update the plan at .plans/20261129-085805-pipeline-permission-gaps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Close the git grep program-start option in every spelling. Today `Bash(git grep*-O*)` and `Bash(git *--open-files-in-pager*)` miss `git -C <root> grep -O vim x` (it matches the new local_git_rules grep rule and the existing submoduleAllow grep rule), `git grep -iOvim x` (joined short options) and `git grep --open=vim x` (a shortened long option). Use rules that cover all three, for example `Bash(git *grep*O*)` plus `Bash(git *grep*--op*)`, and list the fail-closed cost (a pattern with a capital O) in Breaking changes. Or drop the shared `Bash(git grep*)` and send the skills to the Grep tool. Add the three texts as negative tests, and update Evidence row 16, Step 2, Step 12, the lesson and the Open items check. (evidence: plan:45, plan:60, plan:151, plan:152; render.mjs:336; auto-pipeline.sh:275-287)

SHOULD FIX:
1. Name in Breaking changes that `Bash(git *--output*)` refuses a commit message with `--output` (for example `--output-format`, used in auto-pipeline.sh:455 and :489), and that a headless commit can then stop. Better: limit the rule to log/diff/show and their -C forms. Add a test for the commit-message case. (evidence: plan:146; skill-auto-pipeline SKILL.md:162)
2. In the local_git_rules test, start the "no DASH_LOCAL_REPOS" body with `unset DASH_LOCAL_REPOS`: pipelineBash passes process.env through, and a dashboard pipeline run has the variable set. (evidence: test/bootstrap-project.test.mjs:122)
3. In the run-settings and kept-CONFIG tests, set REPO, make the acme-web and worktree folders, and list real_read_rules, home_bash_rules, local_git_rules and browser_port_rules in the pipelineBash functions. Say that the upgrade step of the kept-CONFIG test changes nothing (the script is already from the new template). (evidence: auto-pipeline.sh:38; test/bootstrap-project.test.mjs:120; render.mjs:969-977)
4. Add a dashboard.test.mjs case for the chatStart() wiring (a pipeline project with a worktree folder, a transcript for it, a <slug>-settings.json with the exact push rule and a settings.json deny; check the spawn line for --disallowedTools and the push rule). Or write why it cannot be done. (evidence: plan:200; dashboard.test.mjs:733, :812)
5. Make Evidence row 13 and Step 3 agree: do not give the main checkout diff, grep and ls-files rules (they read the owner's uncommitted work), or change the row 13 text. (evidence: plan:57, plan:152)
6. Make Evidence row 4's verb list the same as Step 3's (add rev-list and cat-file). (evidence: plan:48, plan:152)
7. Update parent entry 5: no push guards, the exact auto/<slug> rules, run-rules.mjs with chatRules()/localRepos() in place of runOverlay(), and the test files run-rules.test.mjs and watcher.test.mjs in place of dashboard.test.mjs. (evidence: .plans/20261127-233245-hands-off-pipeline-parent.md:175-176)

ADD THESE EDGE CASES:
- A merged PR whose remote branch was deleted but whose worktree is still there: the plan chat can push auto/<slug> again with no prompt. Write it as accepted, or let chatRules() refuse a merged run.
- `git push -u origin auto/<slug> 2>&1` does not match the exact rule; add it to the Open items check.
- A group project root that is a symlink or ends with "/": make it canonical (pwd -P) or name the gap.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
