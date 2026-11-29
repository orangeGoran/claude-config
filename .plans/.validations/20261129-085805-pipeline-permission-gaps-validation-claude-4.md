**Validation round:** 4

## Plan validation: 20261129-085805-pipeline-permission-gaps.md

**Verdict:** APPROVE WITH CHANGES

The round 3 edits reached every section the caller named. Evidence rows 4, 13 and 16, Decisions, Contracts, Steps 2, 3, 8, 11 and 14, Tests and Open items all say the same things: `show`/`cat-file` only for the run worktree, seven deny rules, the `--chat-rules)` text check with a 5 s timeout, the `trap`, and the watcher chat case with a fake `claude` that logs its arguments. Step 17 and Affected files also say "seven". One blocking gap is left: no step and no test makes sure that the rendered `--chat-rules` passes the server's text check. Without that, the chat feature can be off with every test green. There are also three should-fix items.

### Blocking issues

- [Wiring / Tests] Step 8 does not say that `--chat-rules` must be a `case` arm, and no test of the rendered template checks the text that the server looks for. Step 11 and the Decisions call the subcommand only when `/^\s*--chat-rules\)/m` matches the script text. But Step 8 says "after the `--status` subcommand block: add the subcommand", and the Mirror line says "`--describe` / `--status` → `--chat-rules <slug>`". The `--status` block is an `if [ "${1:-}" = "--status" ]` (auto-pipeline.sh:517), not a `case` arm. Only `--describe` is a `case` arm (auto-pipeline.sh:502-511). An implementer who copies the block next to it writes `if [ "${1:-}" = "--chat-rules" ]`. Then the regex never matches, and `chatStart()` never calls the script, in every project. All planned tests still pass: the bootstrap test runs the script directly (plan:190), and the watcher fake launchers have their own `--chat-rules)` arm (plan:204). — Fix: in Step 8, write the subcommand as `case "${1:-}" in --chat-rules) … ;; esac` (or as an arm of the existing `--describe` case). In the `--chat-rules` test of `test/bootstrap-project.test.mjs`, add an assertion that the rendered `.claude/scripts/auto-pipeline.sh` text matches `/^\s*--chat-rules\)/m`, the same regex as Step 11.

### Non-blocking concerns

- [Discrepancy] The plan cites "`modesFor()`" twice (Decisions plan:70, Step 11 plan:170). No such function exists. The check of `--describe)` with a 5 s timeout is `pipelineModes()` (server.mjs:236-257; the regex is at :244 and `timeout: 5000` at :246). The wrong name came from the round 3 report. — Replace `modesFor()` with `pipelineModes()`.
- [Step precision] Step 5 says to replace the two strings `"Bash(git push -u origin auto/*)", "Bash(git push origin auto/*)"` inside the `pr_rules` array literal (auto-pipeline.sh:227-231) with `(if $s == "" then [] else [ … ] end)`. If you put that in place of the two strings, jq puts an array inside the array: `["a", (["b"])]` gives `["a",["b"]]`. Then `permissions.allow` holds a nested array, and `jq -r '.permissions.allow[]'` and `build_allow_rules()` print JSON text, not rules. The `out-pr.json` test would catch it, but the instruction is wrong as written. — Write it as `[ …the other entries… ] + (if $s == "" then [] else [ … ] end)`, or use `(if $s == "" then empty else (a, b, c) end)` inside the array.
- [Scope / stated guarantee] The `Bash(git *log*stash*)` deny rule does not keep stashed work out of a session, but Decisions (plan:68) present it as part of that guarantee. Three ways around it, with rules the plan allows: (1) `git -C <sibling> rev-parse stash` (allowed by `rev-parse*`) gives the SHA, and `git -C <sibling> log -p -1 <sha>` shows the stashed diff without the word "stash". (2) `git -C <main or sibling> log -p --all` lists `refs/stash` too. (3) `refs/stash` is shared by all worktrees of a repo (git-worktree: only `refs/bisect`, `refs/worktree` and `refs/rewritten` are per worktree), so the shared `Bash(git show*)` and `Bash(git diff*)` (render.mjs:397) in the run worktree read the main checkout's stash with `git show stash@{0}`. The rule also refuses commands it should not (`git log --grep "stash fix"`, plan:153), and it makes Hard rules plan:84 wrong ("the new shared deny rules block only write or program options of git"). — Either remove `Bash(git *log*stash*)` (deny rules become six; update Evidence row 16, Decisions, Contracts, Steps 2, 14 and 17, Affected files, Breaking changes and the tests), or keep it and write the limit: "a stash is a commit in shared refs; history verbs and the worktree's shared rules can still read it; the rule only refuses the plain spelling". In either case, correct plan:84.
- [Tests] Round 3 C1 asked for a case where a launcher with no `--chat-rules` text is not called (round-3 log, C1). The plan added the check but not this test. — In the watcher chat case, add a third project whose script has no `--chat-rules)` arm. Assert that its `args.log` has no `--chat-rules` line after a chat message. This proves that an older script never runs its install prewarm.
- [Never stop processes by name / test hygiene] Hard rules plan:85 says "No new process", but the new chat case starts two chat relays with the fake `claude`. The existing `after()` ends them by their socket path (watcher.test.mjs:201-205), and the existing chat case stops its chat with `/api/chat/stop` (watcher.test.mjs:426). — End both new chats with `POST /api/chat/stop` and `unregister()` the projects at the end of the case, and correct the "No new process" sentence.

### Edge cases the plan should address

- In the watcher chat case, the PR updater of plan `20261129-085804` (it lands before this plan: Waits for, plan:5) can act on `cr-open` and `cr-merged`. The fake `gh` ignores `state=open` and returns every row of `list.json` (watcher.test.mjs:42-47), and the two projects are not git repos. Register both projects with `autoUpdatePrs: false` (plan 4 adds this registry key), so a PR-update git call or lock cannot get in the way of the chat message (plan 4 makes `chatMessage()` refuse while `prUpdateHeld()`).
- When `$1` is empty (the preflight call), `local_git_rules` still prints rules for the main checkout. That is fine, because `check_run_permissions()` reads only `run_commands()` (auto-pipeline.sh:290-321). One test assertion that `out-pre.json` has no worktree rule would keep that contract.
- In the launch loop, `write_run_settings` runs at auto-pipeline.sh:740, before `git submodule update --init` at :779. So `$1/<p>` for a submodule exists only as an empty folder at that moment. Step 3 does not require a submodule folder to exist, so the rules are written. Keep it that way: do not add an "is a git repo" check for submodule roots.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (one exception: `modesFor()` should be `pipelineModes()`)
- [x] Reference implementation mirrored, deviations justified (the `--status` mirror conflicts with the `case`-arm check: blocking item)
- [x] Breaking changes for changed symbols listed (consumer search done: `repoAllowRules` has one caller at server.mjs:3186; `origin auto/*` has no other consumer; `submoduleAllow` grep is covered)
- [x] Wiring & registration matches the code (`./watch.mjs` import at server.mjs:40, `ENV` at :159, `proj.group` at :207, `launcherScript` at :203, `allProjects` at :258, `prsFor` at :1662)
- [x] Scope stays inside the goal; no open decision is taken silently (roadmap: no repo-level open decisions; parent entry 5 matches)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint is added or changed)
- [x] Restart after dashboard changes respected (Hard rules and Open items)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up names; no client names)
- [x] Global rules affect every project respected (no root CLAUDE.md or merge-parent change)
- [ ] Never stop processes by name respected (no kill by name, but the "No new process" claim is wrong; stop the new chats)
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists in .claude/scripts/)

```
Update the plan at .plans/20261129-085805-pipeline-permission-gaps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In Step 8, write the --chat-rules subcommand as a case arm (case "${1:-}" in --chat-rules) ... ;; esac, or an arm of the existing --describe case), not as an if-block like --status. In the --chat-rules test of test/bootstrap-project.test.mjs, assert that the rendered .claude/scripts/auto-pipeline.sh text matches /^\s*--chat-rules\)/m, the same regex as Step 11. Update the Mirror line so that it does not point at the --status if-block. (evidence: auto-pipeline.sh:502-511 is a case, :517 is an if; plan:164, plan:170, plan:105)

SHOULD FIX:
1. Replace "modesFor()" with "pipelineModes()" in Decisions and Step 11. (evidence: server.mjs:236-257; plan:70, plan:170)
2. In Step 5, add the exact push and fast-forward rules with "+ (if $s == "" then [] else [...] end)" after the closing bracket of the pr_rules array, or with "empty"/(a, b, c) inside it. Do not put an array literal inside the array. (evidence: auto-pipeline.sh:227-231; plan:161)
3. Bash(git *log*stash*) does not keep stashed work out: rev-parse stash plus log -p <sha>, log -p --all, and the shared git show/diff in the run worktree (refs/stash is shared by all worktrees) all read it. Either remove the rule (six deny rules; update Evidence row 16, Decisions, Contracts, Steps 2/14/17, Affected files, Breaking changes, Tests), or keep it and write this limit in Decisions. Correct Hard rules "block only write or program options of git". (evidence: plan:68, plan:84, plan:153; render.mjs:397)
4. In the watcher chat case, add a project whose launcher has no --chat-rules) arm, and assert that its args.log gets no --chat-rules line after a chat message. (evidence: round-3 log C1; plan:204)
5. End both new chats with POST /api/chat/stop and unregister the projects at the end of the case. Correct the "No new process" sentence in Hard rules. (evidence: watcher.test.mjs:201-205, :426; plan:85)

ADD THESE EDGE CASES:
- Register cr-open and cr-merged with autoUpdatePrs: false, so the PR updater of plan 20261129-085804 does not act on them (the fake gh ignores state=open).
- Assert that out-pre.json (no worktree argument) has no worktree rule.
- Keep the submodule tree roots without a "folder is a git repo" check: the launch writes the overlay before git submodule update (auto-pipeline.sh:740 vs :779).

Do not change anything the validation did not flag.
```
