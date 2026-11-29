**Validation round:** 1

## Plan validation: 20261129-085805-pipeline-permission-gaps.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The references are correct (functions, call sites, tests, docs bullets). One guard is wrong as written: `Bash(git push *:*)` ends in `:*`, and the launcher, `verify.mjs` and Claude Code all read a final `:*` as "prefix". So that guard denies every push, and the plan's own unit test fails. The trailing ` *` of the two `auto/* *` guards can have the same problem in Claude Code (not verified). Also: `git grep` is not read-only (`-O` runs a program), an existing anchored assertion in the dashboard chat test breaks, and the sibling scan of the parent folder lets a run read other projects' repos.

### Blocking issues

- [Security / lesson 1] The guard `Bash(git push *:*)` ends with `:*`. The launcher matcher reads a final `:*` as a prefix — `auto-pipeline.sh` template line 282: `case "$pat" in *':*') pat="${pat%:\*}*" ;; esac`. So the pattern becomes `git push **`, which matches every push, `git push origin auto/<slug>` too. `verify.mjs:142` does the same (`replace(/:\*$/, '*')`), and Claude Code reads `Bash(x:*)` as its legacy prefix syntax. — evidence: plan line 68 (Decisions), Step 4 (line 143), Tests line 165 ("`git push origin auto/2026…` do not match (exit 1)"); template `auto-pipeline.sh:275-287`; `verify.mjs:139-144`. — Why it breaks: every "to PR" push and every chat push is denied, which is the lesson 1 failure (`lessons.md:7`). The plan's own test "the overlay pushes still pass" fails against the current `rule_matches()`. — Fix: no deny rule may end in `:*`. Options: (a) drop the refspec guard and stop the refspec another way (for example a PreToolUse hook in the run settings file that allows only `^git push( -u)? origin auto/[A-Za-z0-9._-]+$`, tested in `npm test`); or (b) choose a refspec pattern that does not end in `:*` and prove it with `rule_matches`. Add a test case that runs each guard through `rule_matches` against `git push origin auto/<slug>` and expects exit 1.
- [Security / not verified] The guards `Bash(git push origin auto/* *)` and `Bash(git push -u origin auto/* *)` end with ` *`. In Claude Code a final ` *` is a word-boundary prefix (the same as the old `:*`), and it can also match the bare command (`git push origin auto/x` with nothing after it). `rule_matches()` (a bash glob) needs the space, so `npm test` passes either way. Harness constraints (plan line 180) postpone the check until the first real "to PR" run. — evidence: plan lines 68, 101, 143, 180. — Why it breaks: if Claude Code matches the bare push, every run push is denied and the run ends BLOCKED at ship. — Fix: before this design is final, prove how Claude Code reads a final ` *` (the Claude Code permissions doc, or a manual `claude -p` check by the owner before the merge, written in the plan). Otherwise use the hook design of the item above for all four guards. In both cases, write the fallback in Open items.

### Non-blocking concerns

- [Security] `Bash(git grep*)` in the shared list is not read-only: `git grep -O<cmd>` / `--open-files-in-pager=<cmd>` runs a program. This goes against the plan's own decision "No rule for arbitrary code" (line 70), and the shared list is in every project's `settings.json`, interactive sessions included. The same applies to the `grep` verb in `local_git_rules()`. The existing `submoduleAllow()` already has `grep*` (`render.mjs:336`), and `Bash(git diff*)` / `git log*` / `git show*` allow `--output=<file>` (`render.mjs:390`). — Suggestion: add deny rules `Bash(git grep *-O*)` and `Bash(git grep *--open-files-in-pager*)` (check them against the `verify.mjs` `overlay` samples), or say in Decisions that the risk is accepted and why.
- [Privacy / scope] `local_git_rules()` gives read rules for the first 20 git checkouts in the parent folder of the main checkout. A folder like `~/Workspace` often holds the repos of other projects or clients, so a run of one project can `git -C … log/show/grep` another client's repo with no prompt. The limit of 20 also cuts by alphabetic order, so the sibling that is really needed can be left out with no message. — evidence: plan lines 65 and 142. — Suggestion: take the siblings from an explicit list (a CONFIG array, for example `RELATED_REPO_DIRS`, filled from `bootstrap.json`), or keep the parent-folder scan but only for checkouts whose `origin` has the same owner as this repo's `origin`. When more than 20 match, write a log line.
- [Tests] The existing assertion `dashboard.test.mjs:812` ends with `--resume ses-mine$`. With the plan's overlay file, the first spawn line ends with `--allowedTools Bash(gh pr edit*)`, so line 812 fails. Line 905 (`--fork-session$`) also fails while the file is still there. And `/api/chat/new` in the middle of that test ends the live session that lines 815-834 depend on. — Suggestion: say exactly where the new steps go (after line 914, at the end of the test) or put them in their own test, and change the regex at 812 (or remove the file before 812).
- [Tests] The scout-test assertion "no `--disallowedTools`" cannot fail: the demo repo has no settings deny and no run file for the scout slug (`dashboard.test.mjs:1658-1688`). — Suggestion: write `auto-runs/<scout slug>-settings.json` with a deny list first, and assert that the root chat does not get it (see the root-chat edge case below).
- [Breaking changes] Step 9 passes the repo `settings.json` deny list as `--disallowedTools` to every chat, of every project, with or without a run (`repoAllowRules([wtPath, proj.root], 'deny')`). Breaking changes (line 136) lists this only for headless runs. — Suggestion: add the chat case: for example, a worktree chat can no longer approve `rm -rf …` from its permission card.
- [Breaking changes] The overlay always holds `git add*`, `git commit*`, `git restore*`, `git mv*`, `mkdir*` and `Edit(//<repo>/.plans/auto-runs/**)` (template `auto-pipeline.sh:236-246`). So a chat of a "verify" run now commits with no prompt. Line 135 says only "no push rule". — Suggestion: say so in Breaking changes.
- [Consistency] Evidence row 13 says no rule for "Read of the main checkout from a worktree run: … the wrong tree". `local_git_rules()` does give `git -C <main checkout>` read rules (row 4). — Suggestion: write one sentence on why a git read of the main checkout is fine but a Read is not.
- [Docs] The contracts.md bullet (Step 11) says "the other git checkouts in the parent folder … and their submodules". Step 3 adds submodules only for the main checkout and the worktree. — Suggestion: make the bullet match Step 3.
- [Estimates] "about 150 lines", "about 215 lines", "11", "about 365 commands" come from scripts outside the repo, with no command given. This is fine by the caller's instruction, but the lesson text (Step 12) puts the number into the repo. — Suggestion: keep it as "hundreds" or name the measuring method.
- [Redundancy] After Step 1, `Bash(git rev-list*)` is in the shared list and still in `pr_rules` (`auto-pipeline.sh:229`). — Suggestion: say whether it stays (harmless) or goes.

### Edge cases the plan should address

- A root chat (`wtPath === proj.root`) of a plan whose `<slug>-settings.json` still exists. For example, `--cleanup` exits at "Branch not merged" (`auto-pipeline.sh:574-575`) before `rm -f` of the settings file (line 578). `runOverlay()` then gives `git commit*` and `git push origin auto/*` to a chat on the base branch of the main checkout. Give the overlay only when the chat runs in the run worktree (`wtPath !== proj.root` and the worktree exists).
- A settings file that is not valid JSON, or a `permissions.allow` that is not an array. Step 8 says "when the JSON parses"; also make the code skip entries that are not strings.
- No match for `"$(dirname "$REPO")"/*/` (the glob stays as typed). The `[ -e "$d/.git" ]` filter covers it, but the test should have a parent folder with no siblings.
- A submodule path in `.gitmodules` with a space: the filter drops it (covered). Nested submodules (recursive) get no rules: say so.
- A run resumed with a CONFIG block from an older template: `local_git_rules` reads only `REPO`/`WORKTREES_ROOT`, so this is fine. The resume call now passes `"$wt"`; check that `existing_worktree` can give the legacy flat path, and that this path also passes the character filter.
- Two runs that start at the same time write different `<slug>-settings.json` files (one file per slug), so there is no race. No action.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`real_read_rules`, `home_bash_rules`, `write_run_settings` with its 3 callers at template lines 625/696/740, `build_allow_rules` reads deny, `add_dir_args`, `start_session` line 487, `repoAllowRules` server.mjs:2698 with one caller at 3162, `chatStart` 3147, `submoduleAllow` render.mjs:335, `git cat-file*` at 394, `hasBrowserTest` block 444, `verify.mjs` overlay at 145, `pipelineBash` test:118, the chat test at 775, the scout test at 1658, lessons 1/3/5/25/29, the contracts.md submodule bullet at 165, the plans-dashboard.md Permissions bullet at 282)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done) — the chat-deny and verify-mode commit cases are missing (non-blocking)
- [x] Wiring & registration matches the code
- [ ] Scope stays inside the goal; no open decision is taken silently — the sibling scan reaches other projects' repos (non-blocking)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope — N/A (no HTTP endpoint)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up `acme-*`, `/home/ana`)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — the planned guard test cannot pass with `Bash(git push *:*)`, and dashboard.test.mjs:812 breaks
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail

```
Update the plan at .plans/20261129-085805-pipeline-permission-gaps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Remove or replace the deny guard Bash(git push *:*): a rule that ends in ":*" is a prefix rule for rule_matches() (template auto-pipeline.sh line 282), for verify.mjs (line 142) and for Claude Code, so it denies every push, git push origin auto/<slug> too. Pick a guard that does not end in ":*" (or a PreToolUse hook in the run settings file that allows only ^git push( -u)? origin auto/[A-Za-z0-9._-]+$), and add a test that runs each guard through rule_matches against "git push origin auto/<slug>" and "git push -u origin auto/<slug>" and expects exit 1. (evidence: skills/bootstrap-project/templates/core/dot-claude/scripts/auto-pipeline.sh:282, skills/bootstrap-project/scripts/verify.mjs:142, plan Step 4 and Tests line 165)
2. Prove how Claude Code reads a final " *" in a deny rule before you keep the guards Bash(git push origin auto/* *) and Bash(git push -u origin auto/* *): if it also matches the bare "git push origin auto/x", every run push is denied. Write the proof (doc reference or an owner check before the merge) in the plan, or move the guards to the hook design, and put the fallback in Open items. (evidence: plan lines 68, 101, 180; skills/bootstrap-project/references/lessons.md:7)

SHOULD FIX:
1. Treat git grep as able to run a program (-O / --open-files-in-pager): add deny rules for those flags (check them against the verify.mjs overlay samples), or write the accepted risk in Decisions. The same goes for the grep verb of local_git_rules(). (evidence: plan line 70; render.mjs:336)
2. Limit local_git_rules() siblings to repos the project names (a CONFIG list from bootstrap.json), or to checkouts whose origin has the same owner, so a run cannot read another client's repo in the same parent folder; log when more than 20 match. (evidence: plan lines 65, 142)
3. In the dashboard chat test, say where the overlay steps go (after line 914 or in a new test), and change the anchored regex at apps/dashboard/test/dashboard.test.mjs:812 (and the one at 905) that the new --allowedTools/--disallowedTools words break. (evidence: apps/dashboard/test/dashboard.test.mjs:812, 905)
4. Make the scout-test assertion able to fail: write auto-runs/<scout slug>-settings.json with a deny list first, and assert that the root chat does not use it. (evidence: apps/dashboard/test/dashboard.test.mjs:1658-1688)
5. Add to Breaking changes: every chat now gets the repo settings deny list as --disallowedTools; a chat of a verify or full run commits with no prompt (the overlay always has git add*/git commit*). (evidence: plan Step 9; auto-pipeline.sh:236-246)
6. Make the contracts.md bullet of Step 11 match Step 3 (submodules only of the main checkout and the worktree), and write why a git -C read of the main checkout is fine while Evidence row 13 refuses a Read of it.

ADD THESE EDGE CASES:
- A root chat (wtPath === proj.root) of a plan whose <slug>-settings.json is still there (for example, --cleanup exits at "branch not merged" before the rm -f at auto-pipeline.sh:578): give the overlay only when the chat runs in an existing run worktree.
- A settings file with bad JSON, or with entries in allow/deny that are not strings: no rules, or only the string entries.
- A parent folder with no sibling checkouts (the glob stays as typed): the function prints only the repo's own rules.
- Nested submodules get no rules: say so.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
