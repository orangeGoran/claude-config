**Validation round:** 3

## Plan validation: 20261129-085805-pipeline-permission-gaps.md

**Verdict:** APPROVE WITH CHANGES

The round 2 design holds against the code. The `--chat-rules` subcommand fits in the script as described: after the `--status` block and before `--cleanup`, `--resume` and the launch preflight. `report_mode()`, `existing_worktree()` and `jq` work there under `set -euo pipefail`. The new deny rules block no skill command and no `verify.mjs` overlay sample. Nothing found would give wrong or unsafe work. Four points should be fixed: one wrong claim about older scripts, a watcher test that cannot see the spawn line, a `git difftool -x` gap of the same kind as the `git grep -O` gap the plan already closes, and the test waits.

### Blocking issues

None.

### Non-blocking concerns

- [Discrepancy / side effect] The plan says an older script with no `--chat-rules` "prints the usage and exits 1" (Decisions, "The chat does not read the run settings file"). That is wrong. In the current template, `--chat-rules <slug>` matches no subcommand, so it reaches the launch loop. There both words go into `PLANS` (auto-pipeline.sh:648-656), and then `check_install_tool` runs (auto-pipeline.sh:658). That runs `INSTALL_PREWARM_CMD` in the main checkout (auto-pipeline.sh:187-193), or exits with a FATAL line when the install tool is missing. Only after that does it exit 1 with "No terminal to ask for mode" (auto-pipeline.sh:665-667), because the server gives no stdin. The result still fails closed: `chatRules()` finds no push line. But until a project is upgraded, every chat that starts in a worktree runs the prewarm command in the main checkout. Fix: have `chatStart()` call `--chat-rules` only when the script text has the subcommand. This mirrors `modesFor()`, which tests `/^\s*--describe\)/m` on the script text before it runs `--describe` (server.mjs:244-245). Also correct the sentence in Decisions.
- [Test feasibility] The watcher chat case says "the spawn line that the fake `claude` logs". The `FAKE_CLAUDE` of `watcher.test.mjs` logs nothing: it only speaks the stream-json protocol (watcher.test.mjs:58-71). Only the `FAKE_CLAUDE` of `dashboard.test.mjs` writes `claude-calls.log` (dashboard.test.mjs:44-48). The plan's fallback fires only "when the watcher harness cannot start a chat". That never happens: the harness does start chats (watcher.test.mjs:412-427). So the assertion as written cannot be made. Fix: add one line to the watcher `FAKE_CLAUDE` that appends `process.argv.slice(2).join(' ')` to a log under `FAKE_GH_DIR`, and list that edit in Affected files. Or move the case to `dashboard.test.mjs` and remove that file from "Not changed, checked".
- [Test feasibility] The watcher case says "after the PR cache expires, or in a second project". `PR_TTL` is a fixed 60000 ms with no env override (server.mjs:1597), so a test cannot wait for it. Fix: use the second project only.
- [Test feasibility] The case says "a worktree folder for `auto/<slug>` (`git worktree add`)". `makeRepo()` makes no git repo (watcher.test.mjs:146-156), so `git worktree add` fails there. `chatStart()` only needs `existsSync(worktreeOf(proj, slug))` (server.mjs:468-470). Fix: make the folder `<tmp>/worktrees/<name>/<slug>` with `mkdirSync`.
- [Security / consistency sweep] Two existing prefix rules also match commands that start a program, the same kind of defect as `git grep -O`, which the plan removes:
  - `Bash(git diff*)` (render.mjs:390) and the new `Bash(git -C <worktree> diff*)` also match `git difftool -x <cmd>`. The new deny `Bash(git *--ext*)` catches `--extcmd=`, but not the short `-x` or `--tool=`.
  - `Bash(git fetch*)` (render.mjs:394) and the `fetch` verb of `submoduleAllow()` (render.mjs:336) also match `git fetch --upload-pack=<cmd> <local path>`.
  Fix: add the deny rules `Bash(git *difftool*)` and `Bash(git *--upload-pack*)`. No skill uses either command (grep of `skills/` and `.claude/skills/`). Add them to Evidence row 16, the `rule_matches` test and the `contracts.md` sentence. Or name them in Open items as a known gap. Either way, the plan must not claim that row 16 closes the whole class.
- [Robustness] Step 8 makes a temp file with `mktemp` and removes it after `jq`. When `write_run_settings` fails under `set -e` (for example, no `jq`), the temp file stays in `$TMPDIR`. Suggestion: `trap 'rm -f "$tmp"' EXIT` in the subcommand. Note also that the test assertion "no file is left in `.plans/auto-runs/`" cannot fail, because `mktemp` writes to `$TMPDIR`, not `.plans/auto-runs/`. Check `$TMPDIR` instead, or drop the assertion.
- [Performance] `chatStart()` is synchronous, and the new `execFileSync` call has `timeout: 10000`, so a slow `git worktree list` stops the whole server for up to 10 s. Today the call runs in milliseconds (a few `git` and `jq` calls). Suggestion: keep it, but use a lower timeout (for example 5000, like `modesFor`), or write the trade-off in Decisions.

### Edge cases the plan should address

- The watcher chat case must wait until the PR list is loaded before it sends the message. `prsFor()` returns `{}` and only starts the refresh on its first call (server.mjs:1662-1666). Without a wait, the open-PR case is flaky: the chat starts with today's rules. For example, poll `/api/state` until the plan shows its PR.
- Slug `..` matches `^[A-Za-z0-9._-]+$`. With the plan's `"$RUNS_DIR/$slug.md"`, it becomes `.plans/auto-runs/...md`, which does not exist, so the subcommand exits 1. This is harmless, but a test case for `..` would make it explicit.
- An older script during the time before the upgrade: see the first concern. Add a watcher or unit case: a launcher with no `--chat-rules` text is never called by the chat.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (except the older-script behaviour and the watcher fake `claude` logging, see above)
- [x] Reference implementation mirrored, deviations justified (`--describe` guard pattern not mirrored for `--chat-rules`, see above)
- [x] Breaking changes for changed symbols listed (consumer search done: `repoAllowRules` has one caller at server.mjs:3186; `submoduleAllow` and the submodule test at bootstrap-project.test.mjs:1361-1374; `contracts.md:165`)
- [x] Wiring & registration matches the code (`./watch.mjs` import at server.mjs:40; `execFileSync` and `existsSync` imported at server.mjs:28-31; `ENV` at server.mjs:159; `proj.group` and `proj.launcherScript` at server.mjs:203-209)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no endpoint added; another-project and other-slug cases are present)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected (made-up names only; client names not re-checked, as briefed)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists in `.claude/scripts/`)

```
Update the plan at .plans/20261129-085805-pipeline-permission-gaps.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Correct the Decision text about an older script: without --chat-rules, the current template treats both words as plan files, runs check_install_tool (and INSTALL_PREWARM_CMD in the main checkout), then exits 1 with "No terminal to ask for mode". In Step 11, call --chat-rules only when the launcher script text has the subcommand, as modesFor() does for --describe. Add a test: a launcher with no --chat-rules text is not called. (evidence: auto-pipeline.sh:648-667, 187-193; server.mjs:244-245)
2. In the watcher chat case, make the fake claude of watcher.test.mjs log its arguments (one appendFileSync line under FAKE_GH_DIR) and list that edit in Affected files. Or move the case to dashboard.test.mjs and remove that file from "Not changed, checked". The watcher fake claude logs nothing today. (evidence: watcher.test.mjs:58-71; dashboard.test.mjs:44-48)
3. In the watcher chat case, use a second project for the MERGED case (PR_TTL is a fixed 60 s), make the worktree with mkdirSync (makeRepo() makes no git repo), and wait until the PR list is loaded before the chat message. (evidence: server.mjs:1597, 1662-1666; watcher.test.mjs:146-156)
4. Add the shared deny rules Bash(git *difftool*) and Bash(git *--upload-pack*), or list them as a known gap: Bash(git diff*) and the new git -C <worktree> diff* rule match `git difftool -x <cmd>`, and Bash(git fetch*) and the submodule fetch rule match `git fetch --upload-pack=<cmd>`. Update Evidence row 16, the rule_matches test and the contracts.md sentence. (evidence: render.mjs:336, 390, 394)
5. In Step 8, remove the temp file on every exit (trap ... EXIT). Change the test assertion "no file is left in .plans/auto-runs/": mktemp writes to $TMPDIR, so the assertion cannot fail.

ADD THESE EDGE CASES:
- `--chat-rules ..` exits 1 with no output.
- The open-PR chat case runs only after the PR list is loaded; the first prsFor() call returns {}.
- A chat start while the project still has the older launcher script does not run it with --chat-rules.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
