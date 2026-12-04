**Validation round:** 1

## Plan validation: 20261203-205827-conductor-go.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues

- [Discrepancies / git] D5 selects "each file in `.plans/.validations/` whose name starts with `<slug>-`" and runs `git add -- <paths>` and `git commit --only -m <message> -- <paths>` on that list. Every plan that `/skill-auto-validate-plan` validated has `<slug>-pre-round-<n>.md` snapshots, and they are gitignored — `.gitignore:21` `.plans/.validations/*-pre-round-*.md`; the same line is in every bootstrapped project (`skills/bootstrap-project/templates/core/gitignore.fragment:20`); the skill writes them (`.claude/skills/skill-auto-validate-plan/SKILL.md:43`) and its own staging command uses a quoted glob pathspec, because git "skips the gitignored `-pre-round-*` snapshots without an error" (`SKILL.md:120-122`). With an explicit list, `git add` exits 1 ("paths are ignored"), and `git commit --only -- <ignored path>` fails ("pathspec did not match any file(s) known to git"). So `dash push` fails for every validated plan (only jump plans, which have no validation files, pass). The "skipped when unchanged on origin" check also never skips a plan, because an ignored file is never on origin. The test fixture in Tests ("a validated plan `alpha` with two validation files") would not catch this, because `goRepo().validate()` writes only `-validation-round-1.md` (`apps/dashboard/test/watcher.test.mjs:3712-3715`) and the test repo has no `.gitignore`. Fix: build the path list only from files that git does not ignore. Either mirror the skill's quoted pathspec (`git add -- .plans/<slug>.md ':(glob).plans/.validations/<slug>-*'` or the quoted glob), or filter the list with `git check-ignore` / `git ls-files --others --exclude-standard --modified -- <paths>`. Then pass the same filtered list to `commit --only`, the unchanged check and the `files` count. Add a test: the push fixture has a `.gitignore` with the pre-round line and a `<slug>-pre-round-1.md` file. The push gives 200, and `git show --name-only` does not list the snapshot.

### Non-blocking concerns

- [Tests / harness] `goRepo()` sets no git identity in the repo (`watcher.test.mjs:3699-3706`). The test's own `git()` helper uses `GIT_ENV` (`watcher.test.mjs:99-100`), but the server runs with the throwaway HOME. `prWorld()` says why it sets `user.name`/`user.email`: "the server's commits run with the throwaway HOME, which has no git identity" (`watcher.test.mjs:2341-2343`). The server's `git commit` in `conductorPush()` can fail in every push test. Suggestion: name it in the plan's Harness constraints. `pushGo()`/the push tests set `git config user.name/user.email` in the repo, as `prWorld()` does.
- [Tests / naming] The test "Two plans in one commit" uses `dash push go4 a b`, but `go4` is already a `goRepo` of the existing test at `watcher.test.mjs:3835`. A second `goRepo('go4', …)` in the same `tmp` fails at `git remote add origin` (the remote exists). Suggestion: use new names for the new repos (for example `gp1`…`gp9`), and say so.
- [Tests / push-fail fixture] A `pre-receive` hook in a local bare repo does work for a refused push: a push to a path runs `receive-pack`, and its hooks run. But the hook file must be executable (`chmodSync(…, 0o755)`), and the plan does not say so. A non-executable hook is skipped, the push succeeds, and the test fails in a confusing way. Add "mode 0755" to the test line.
- [Tests / placement] The `dash ledger` contracts-line test is planned in `conductor.test.mjs`, but that file has no watched-submodule fixture: its only `submodule` lines are `eventLine` unit cases (`conductor.test.mjs:78-79,93`). The contracts world is in `watcher.test.mjs:1502-1553`. Suggestion: put the `contracts …` ledger line test in the `watcher.test.mjs` "contracts jump" block. Keep only the upgrade line test in `conductor.test.mjs`. Also, a project with no `bootstrap.json` already reads as `missing` (`server.mjs:1161`), so `upgrade <project>: missing` needs no fixture. Pick one fixture, and drop the vague "whichever fits the harness" wording.
- [Discrepancies / D10] `bootstrap` is `missing` for every project that was never bootstrapped (`server.mjs:1161`, `:719`). `dash ledger` then prints `upgrade <p>: missing` for those projects, but `bootstrapUpgrade()` answers `nothing to upgrade` for every state except `outdated` (`server.mjs:1274`). The conductor can propose a step that always fails. Suggestion: print the upgrade line only for `outdated` (and maybe `error`), or have the intro say that `dash upgrade` works only on `outdated`. Also, `upgradeRun` drops `prState` (`bootstrapRunOf()` sets it, `server.mjs:1223`), so the conductor cannot tell an open upgrade PR from a merged one. Consider adding `prState`.
- [Discrepancies / intro text] Step 7 changes the "never push" line but leaves two lines that now contradict the go. (1) The `ask` line still tells the conductor to put "the plans to push with their validation status and git add lines" into the owner message (`conductor.mjs:169`). (2) `dash jump` prints the `jumpConfirm()` output, which tells the reader to run `git add`/`git commit`/`git push` by hand (`server.mjs:2254-2260`). The conductor may only run `dash` (allow rule `Bash(node …/dash.mjs:*)`, `server.mjs:5464`), so following those lines brings a permission prompt to the owner. Suggestion: change the `ask` line ("plans that wait for a go"), and have the intro say: after `dash jump`, use `dash push`, not the printed git lines.
- [Discrepancies / intro text] The rule "push and launch only a plan with validation status READY" (step 7) has no exception for a jump plan, which has no validation status (D6). Add the exception, so the conductor does not stop at step 3 of the plan's own example.
- [Ambiguity / D1–D3] The go rule says "runs the approved steps in order", but in the example step 4 runs while step 3 waits for the merge of step 2 (Example, items 4–5). Say in the intro whether an approved step that does not depend on a waiting step may run before it.
- [Safety / D6] The jump exception trusts any plan header with a good `- **Contracts jump**: <path>` line (`contracts-jump.mjs:96-108`). Any plan file can carry that line, also one that a lead chat wrote, and then it skips the validation check of both routes. Suggestion: also require `proj.watchSubmodules.includes(parseJumpLine(text))`. This mirrors `jumpConfirm()`'s first check (`server.mjs:2223`) and narrows the bypass.
- [Safety / D5] The selection `<slug>-*` also matches the validation files of a longer plan name (`<slug>-something-validation-…`). The validator rule in the skill excludes those (`SKILL.md:36`). The harm is low (still `.plans/` only), but name the rule or reuse it.
- [D4 / pullRoot] `pullRoot()` returns a text, not a status (`server.mjs:2778-2791`), and it runs `git pull --ff-only` with the branch's upstream. A main checkout with no upstream gives "Not pulled". The plan's re-check (`HEAD` must equal `origin/<base>`) covers this correctly. Say in D4 that the return text is only logged or added to the 409 output, so the implementer does not branch on it.
- [Concurrency / D8] The in-memory `Set` stops two pushes at once, but not a push next to the watcher's own `pullRoot()` after a merge in the same root, or next to a `dash launch` fetch. Both take git locks (`index.lock` or ref locks). The result is a clean failure (`ok: false`), not wrong data. Name it in D8, or share the guard with the watcher's pull.
- [Leftover state] When `git add` succeeds and the commit then fails (a pre-commit hook, a merge in progress in the owner's checkout, commit signing that prompts until the 120 s `gitIn` timeout), the plan files stay staged in the owner's index. D7 says the server never resets. Document that the files stay staged, or add a refusal before `git add` when `.git/MERGE_HEAD` or a rebase is in progress.
- [Estimates vs measurements / D11] "4,714 characters today" is measured with a command that the plan elides (`…introText(…).length`), so the number cannot be checked again. I did not verify it (running node is outside this review's limits). Write out the full command.
- [Docs / AGENTS rules] The exception goes only into this repo's `AGENTS.md`. The pushes land in the group's other repos, whose AGENTS.md (from `skills/bootstrap-project/templates/core/AGENTS.md.tmpl:90`) still says "Never push @@PROTECTED_BRANCHES@@ from an automated run". The dashboard server is not an agent that reads those files, so nothing breaks. But the owner's "written exception" exists only in one repo. A template change would change every project (hard rule "Global rules affect every project"), so do not change the template silently. Note it under Open items or as a question for the owner.
- [How to verify] `grep -n "conductor/push" … docs/plans-dashboard.md` passes when any one file matches, so it cannot fail for the docs. Step 11 also does not say that the docs name the route path. Suggestion: grep the docs for `dash push` on its own line.
- [Steps] Step 3 (all of `conductorPush()`: about 10 guards, pull, add, commit, diff check, push, lock) is much longer than 2–5 minutes. Split it: guards; git state check and pull; add, commit and check; push and failure text.
- [Consistency] The Tests section asks the unit test for `dash note` and `READY`, but step 8's string list does not have them. The `dash push` output format in step 5 is `(<n> plans, <f> files)`, but the example prints `(1 plan, 1 file)`. Choose one form (singular for 1), and say whether `files` counts only the changed files.

### Edge cases the plan should address

- A validated plan whose `-pre-round-*` snapshots are gitignored (the blocking item): every real plan has them.
- Duplicate slugs in `slugs` (`['a','a']`): remove the duplicates, or refuse with 400 `bad slugs`.
- A slug that `safeName()` accepts but that is not a plan name (`..`, `.validations`): `safeName` allows dots (`server.mjs:6573`). The 404 handles it, but name it in the refusal test.
- A plan with all files unchanged plus a new validation file: the plan says that it is pushed, not skipped. Test this case too (only the new log goes up).
- `dash push` while a lead chat of the same project is revalidating that plan (it writes the plan and its logs in the same main checkout): the commit can take a half-written round. Consider refusing while the project's lead chat is busy.
- A merge or rebase in progress in the main checkout: `git commit --only` refuses a partial commit there. The plan files then stay staged.
- A base branch with GitHub branch protection (normal for many projects): every push fails. D7 covers this. The conductor then reports the failure each time, so consider one line in the docs.
- The second dashboard on the same HOME: the plan has a test for it. Keep the order of the guards as in D4 (the owner check first), and assert that the refusal changes no git state.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated (`conductorLaunch` :6325, `gitIn` :2774, `pullRoot` :2778, `pipelineBase` :4470, `ownerQuestions` import :53, `parseJumpLine` import :55, `jumpConfirm` :2221, `jumpCards`/`jumpCard` :2194/:2178, `bootstrapUpgrade` :1271, `ledgerState` :1664 with `projects` at :1723, state `bootstrap`/`bootstrapRun` :719/:723, `ownsConductors` :5908, `NOT_OWNER` :6081, `safeName` :6573, `projByName` :298; `goRepo`/`launchGo`/`dashRun` at watcher.test.mjs:3699/3719/3729; `introText` bound 5000 at conductor.test.mjs:149; "never push, merge" at conductor.mjs:174)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; `projects[]` readers in page/app.js and tests use `name`, `short`, `color` only)
- [x] Wiring & registration matches the code (POST block next to `/api/conductor/launch` :6951; `COMMANDS` dash.mjs:245; the allow rule covers every dash subcommand, server.mjs:5464)
- [x] Scope stays inside the goal; no open decision is taken silently (one note: the project-template AGENTS.md exception)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (mostly, but the push fixture misses gitignored snapshots, the git identity and the hook mode)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail (the docs grep cannot fail)

```
Update the plan at .plans/20261203-205827-conductor-go.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In D5 (and step 3), build the commit's path list only from files that git does not ignore: the validated plans have gitignored `<slug>-pre-round-<n>.md` snapshots, and an explicit `git add -- <ignored path>` exits 1 and `git commit --only -- <ignored path>` fails. Mirror the skill's quoted glob pathspec (`git add -- .plans/<slug>.md '.plans/.validations/<slug>-*'`), or filter with `git check-ignore`. Use the same filtered list for `commit --only`, the "already pushed" check and the `files` count. Add a push test whose repo has a `.gitignore` with `.plans/.validations/*-pre-round-*.md` and a `<slug>-pre-round-1.md` file: the push gives 200 and the commit does not hold the snapshot. (evidence: .gitignore:21; skills/bootstrap-project/templates/core/gitignore.fragment:20; .claude/skills/skill-auto-validate-plan/SKILL.md:43,120-122; apps/dashboard/test/watcher.test.mjs:3712-3715)

SHOULD FIX:
1. In Harness constraints and step 9, set `git config user.name` / `user.email` in each push test repo, as prWorld() does: the server commits with the throwaway HOME, which has no git identity. (evidence: apps/dashboard/test/watcher.test.mjs:2341-2343, 3699-3706)
2. Use new repo names for the push tests (for example gp1…gp9). `go4` is already used by an existing goRepo test. (evidence: apps/dashboard/test/watcher.test.mjs:3835)
3. In the "Push fails" test, say that the bare repo's `hooks/pre-receive` is written with mode 0755.
4. Move the `contracts …` ledger line test to the "contracts jump" block of watcher.test.mjs (conductor.test.mjs has no watched-submodule fixture). Assert `upgrade <project>: missing` (a project with no bootstrap.json), or name one outdated fixture. Drop "whichever fits the harness". (evidence: apps/dashboard/test/conductor.test.mjs:78-93; apps/dashboard/test/watcher.test.mjs:1502; apps/dashboard/server.mjs:1161)
5. In D10, print the upgrade line only for states that `dash upgrade` can act on (`outdated`, maybe `error`), or have the intro say that `dash upgrade` works only on `outdated`. Consider adding `prState` to `upgradeRun`. (evidence: apps/dashboard/server.mjs:1274, 1223)
6. In step 7, also change the `ask` line (it still asks for "the plans to push … and git add lines"), and tell the conductor to use `dash push`, not the git lines that the `dash jump` output prints. (evidence: apps/dashboard/conductor.mjs:169; apps/dashboard/server.mjs:2254-2260)
7. In step 7, add the jump-plan exception to the rule "push and launch only a plan with validation status READY" (D6).
8. In D1–D3 and step 7, say whether an approved step that does not depend on a waiting step may run before it (the example runs step 4 before step 3).
9. In D6, also require that the jump line's path is in `proj.watchSubmodules`, as jumpConfirm() checks. (evidence: apps/dashboard/server.mjs:2223)
10. In D5, exclude the validation files of a longer plan name that starts with `<slug>-`, as the skill's naming rule does. (evidence: .claude/skills/skill-auto-validate-plan/SKILL.md:36)
11. In D4, say that the pullRoot() return text is only reported, and that the HEAD == origin/<base> re-check decides. (evidence: apps/dashboard/server.mjs:2778-2791)
12. In D8, name the race with the watcher's own pullRoot() and the `dash launch` fetch in the same root (a clean ok:false), or share the guard.
13. In D7, say that the plan files stay staged when `git add` worked and the commit failed (hook, merge in progress, signing timeout).
14. In D11, write out the full measuring command of the 4,714-character figure.
15. In Open items or as an owner question, note that the bootstrapped projects' AGENTS.md still says "Never push <protected branches> from an automated run". Do not change the template in this plan. (evidence: skills/bootstrap-project/templates/core/AGENTS.md.tmpl:90)
16. In How to verify, replace the docs part of the `conductor/push` grep with a grep that can fail for the docs (for example `grep -n "dash push" docs/plans-dashboard.md`).
17. Split step 3 into smaller steps (guards; git state check and pull; add, commit and diff check; push, failure text and the in-flight set).
18. Make step 8's string list match the Tests section (`dash note`, `READY`). Make the `dash push` output form match the example (`1 plan, 1 file`), and say that `files` counts only the changed files.

ADD THESE EDGE CASES:
- Duplicate slugs in `slugs` (dedupe, or 400 bad slugs).
- `..` or `.validations` as a slug (safeName accepts dots): 404, in the refusal test.
- A plan that is unchanged on origin but has a new validation log: only the log is committed.
- dash push while the project's lead chat revalidates the same plan.
- A merge or rebase in progress in the main checkout.
- A base branch with branch protection on GitHub: every push fails (D7 path).

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.
