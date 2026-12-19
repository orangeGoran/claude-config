---
name: skill-4-verify
@@IF CODEX_IN_VERIFY@@
description: Verify step of the workflow (step 4). Runs a bug-hunt loop of max 2 rounds; round 2 only after a behaviour fix; each round is one Claude /code-review and then one Codex review (the repo's validate-implementation skill; skipped when Codex is missing or out of quota; with --code-review-engine=codex each round is one Codex review only, with the Claude review as its fallback; with --code-review-engine=claude-lean the Claude part is one read-only lean-reviewer agent that gets the patch as a file), and it fixes and re-tests their valid findings (it stops when it converges or only deferrals are left), then audits the result against the hard rules in AGENTS.md (@@HARD_RULE_TITLES@@), contracts, doc comments, tests, secrets, security and plan scope, and reports an evidence table. Use after /skill-3-test; /skill-auto-pipeline calls it unattended.
argument-hint: "[plan file | files] [--unattended] [--no-codex] [--base <ref>]@@VERIFY_ENGINE_HINT@@"
@@END@@
@@IFNOT CODEX_IN_VERIFY@@
description: Verify step of the workflow (step 4). Runs a /code-review bug-hunt loop (max 2 rounds; round 2 only after a behaviour fix; with --code-review-engine=claude-lean each round is one read-only lean-reviewer agent that gets the patch as a file) that fixes defects and re-tests them (it stops when it converges or only deferrals are left), then audits the result against the hard rules in AGENTS.md (@@HARD_RULE_TITLES@@), contracts, doc comments, tests, secrets, security and plan scope, and reports an evidence table. Use after /skill-3-test; /skill-auto-pipeline calls it unattended.
argument-hint: "[plan file | files] [--unattended] [--base <ref>]@@VERIFY_ENGINE_HINT@@"
@@END@@
---

Verify: $ARGUMENTS

You run the **Verify** step: `/skill-1-plan` → `/skill-2-implement` → `/skill-3-test` → `/skill-4-verify` → `/skill-5-ship`.

`--base <ref>` (default `@@BASE_BRANCH@@`): the ref the change is compared with. `<base>` in this skill is that ref.

@@IF CODEX_IN_VERIFY@@
`--no-codex` skips the Codex part of each round (Step 1, item 4).

`--code-review-engine=codex` makes each round of Step 1 one Codex review (item 4) with no Claude part (items 1–3). `--no-codex` wins over it: with both, every round is the Claude part only, and row 1 says `engine: claude (--no-codex)`.

`--code-review-engine=claude-lean` keeps both parts of each round, but the Claude part (item 1) is the **Lean reviewer** of Step 1 in place of the `Skill` call. It also holds with `--no-codex`.

**Order matters.** The bug hunt runs first (each round: Claude, then Codex), the rule audit second. The reviewers' fixes are code too, so the audit must see them.
@@END@@
@@IFNOT CODEX_IN_VERIFY@@
`--code-review-engine=claude-lean` makes item 1 of each round of Step 1 the **Lean reviewer** of Step 1 in place of the `Skill` call.

**Order matters.** The bug hunt runs first, the rule audit second. The reviewer's fixes are code too, so the audit must see them.
@@END@@

## Rules

- Run commands bare, one per call: no pipes, `&&`, redirection or heredocs. Commands come from `AGENTS.md` (**Commands**) and @@MANIFESTS@@ only; a missing one is "not available yet".
- **Unattended** (`--unattended`): never use AskUserQuestion. Fix rule violations and findings that have one clear fix (Step 1). Put everything that needs a decision under **Open items**.
- Do not run `git add`, `git commit` or `git push`. The pipeline commits.
- **A defect of another repo** (the cause is in code, data or an API answer that this repo does not own): do not fix or work around it. Record it as `F<n>. file:line — gist — other repo (<owner/repo or unclear>)`. It is not an open item for the owner. In a pipeline run, `.claude/skills/skill-auto-pipeline/defects.md` ("Defects in other repos") makes it a ticket.

@@REPORTING_RULES@@

## Step 0 — Scope

- The changed files, each command in its own call: `git diff --name-only <base>...HEAD`, `git diff --name-only`, `git diff --cached --name-only`, `git ls-files --others --exclude-standard`.
- A plan file: also read it. Its **Affected files** list is the expected scope, and its **@@PLAN_TESTS@@** section feeds the **Tests** row.
- Unclear scope: interactive, ask; unattended, use the plan's **Affected files** plus the changed files, and record the choice under **Open items**.
@@IF HAS_REPOS_UNDER_TEST@@
- **Versions.** The run tests these repos as they are in their folders, uncommitted edits included. Never change them. Record the version header of the report, each command in its own call:
  ```bash
@@REPOS_UNDER_TEST_CMDS@@
  ```
  Then compare each branch with the branch it should be on:
@@REPOS_UNDER_TEST_EXPECTED@@
  Read an expected branch from an env file with `grep ^<NAME>= <env file>`, never the whole file. A different branch is a warning in the header, not a stop. A folder that is missing, or that is not a git repo, is a warning too, with the reason.
@@END@@

@@IF CODEX_IN_VERIFY@@
## Step 1 — Bug hunt (max 2 rounds; each round is one Claude review, then one Codex review)

The rule audit (Step 2) checks compliance, not logic. Run the bug hunt yourself; do not leave "run /code-review next" for the owner. It is a loop, because a fix that rewrites a query or a branch changes the code that the next review reads. Each round has two reviewers in this order: Claude reads the code, then Codex reads the code that Claude's fixes left. Round 2 repeats both on the result of round 1.

### One round

With `--code-review-engine=codex` (and no `--no-codex`): skip items 1–3 and run item 4. When Codex is OFF in this round for any reason (item 4.1 or 4.2 set it OFF now, or an earlier round set it OFF for the rest of the run, so item 4 is skipped), run items 1–3 as the fallback, and write `Claude: fallback (Codex OFF: <reason>)` in the round log. A round never runs with no reviewer.

1. **Claude.** Invoke the code-review skill: `Skill(skill: "code-review", args: "high --fix")`. You wrote this code, so do not review it inline yourself. With `--code-review-engine=claude-lean`, run the **Lean reviewer** below in place of this call.
2. **Re-test Claude's fixes.** They are not checked yet. List the files it touched (`git diff --name-only`). For each one, run the scoped tests (AGENTS.md, **Commands**, "Test (one file)") again. When it touched an entry point that an end-to-end test covers (a route, a handler, a public interface), also run the matching end-to-end test ("Test (end to end)"). Start each test row in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first. A command that is "not available yet" is skipped with that reason. Fix a failure before the Codex part, or undo the fix as item 3 says.
3. **Record Claude's part:** findings fixed, findings deferred, files touched, re-test result. A finding with one clear small fix in a file that this branch changes is fixed now, also when the defect is older than this branch, and re-tested as item 2 says. A fix that makes another test fail is undone, and the finding is deferred with the reason "no clear fix". Exception: when that test checks the old, wrong behavior that the plan or the finding corrects, change the test to the right behavior and keep the fix. Each deferred finding names one reason: "needs a PO decision", "too large for this PR" or "no clear fix". A defect of another repo is never deferred: it follows the rule in ## Rules. Number each finding `F1`, `F2`, … in the order found.
4. **Codex** (skip with `--no-codex`, or when Codex is OFF for the run):
   1. **Find the CLI (round 1 only).** `command -v codex`, else `test -x ~/.local/bin/codex` (the Bash tool does not load `~/.zshrc`). Use the one you found as `<codex>`. Write the path exactly as `codex` or `~/.local/bin/codex` (with the `~`, not the expanded home folder): the allow rules match that text. Then run `<codex> login status`. Missing or not logged in → **Codex OFF for the run** ("Codex not available"; the fix for the owner: `npm install -g @openai/codex`, then `codex login`). A command that the session refuses ("requires approval") is not a missing CLI: record `permission denied: <command>`.
   2. **Run it.** `mkdir -p .plans/.code-reviews`. The report has one fixed name per branch, `.plans/.code-reviews/<branch-with-slashes-as-dashes>-codex.md`, because `/skill-5-ship`, `/skill-auto-pipeline`, `plan-lanes.mjs` and the plans dashboard read only that name. Each round overwrites it, so in round 2 first copy the findings of round 1 (with their `F<n>` and states) into the round log. Then, as a background Bash with a 10-minute timeout, run the repo's Codex skill as it is:
      ```bash
      <codex> exec --sandbox read-only -o ".plans/.code-reviews/<branch-with-slashes-as-dashes>-codex.md" "Use the validate-implementation skill from this repository (.codex/skills/validate-implementation/SKILL.md) and follow it exactly. Base: <base>. Plan: <plan file or none>. Read the skill file first. Your final message must be only the report." </dev/null
      ```
      Keep `</dev/null` (without it, `codex exec` waits for input forever). Do not pipe the output, and never edit the `-o` file. A non-zero exit, a timeout, an empty `-o` file, or output that mentions a quota, a usage limit, a rate limit or billing → **Codex OFF for this round** with that reason in a few words (`quota: usage limit until 14:00`). A quota or a missing CLI keeps it OFF for the rest of the run; after another failure, try again in the next round.
   3. **Codex OFF never fails this step.** Interactive: tell the owner in one line (`Codex is OFF: <reason> — continuing with Claude only`). Write the reason in the round log and in row 1.
   4. **Check each finding** against the code as `/apply-validation` does: VALID, PARTIALLY VALID or INVALID, each with `file:line` evidence. A finding that repeats an earlier finding keeps its `F<n>`. Number the new ones after the last number and mark them `(codex)`.
   5. **Fix the VALID findings.** Then re-test the touched files as item 2 says. A VALID finding without one clear fix is deferred and goes under **Open items**. A finding with one clear small fix in a file that this branch changes is fixed now, also when the defect is older than this branch, and re-tested as item 2 says. A fix that makes another test fail is undone, and the finding is deferred with the reason "no clear fix". Exception: when that test checks the old, wrong behavior that the plan or the finding corrects, change the test to the right behavior and keep the fix. Each deferred finding names one reason: "needs a PO decision", "too large for this PR" or "no clear fix". A defect of another repo is never deferred: it follows the rule in ## Rules. A finding that argues against an earlier fix is an oscillation: do not change the code, report both versions ("Stop at once").
   6. **Record Codex's part:** VALID, fixed, deferred, files touched, re-test result, and the report path. Codex's "Present but not planned" list goes under **Open items** when a person must decide whether to keep the extra code.

### Move check (subagent, Grep and Read only)

In round 1 only, with any engine (also with `--code-review-engine=codex`), after the reviewers of the round. The built-in review prompt does not name the move risks, so a subagent checks them; you wrote this code, so do not check it inline yourself.

1. **Move gate.** Run each command alone: `git merge-base @@BASE_BRANCH@@ HEAD` (record it as `<merge-base>`), then `git diff --find-renames --name-status <merge-base>`, `git diff --numstat <merge-base>` and `git ls-files --others --exclude-standard`. These read the committed, staged, unstaged and untracked work. A candidate is an `R` or `D` line of the name-status, or a new file (an `A` line or an untracked file) when the same diff has a changed file (in any folder) with 10 or more removed lines in the numstat. No candidate → row 1 says `move check: no move`, and the check ends.
2. **Subagent.** A candidate → first run `git diff <merge-base> -- <candidate sources>` (one call): a renamed or deleted source is gone from its old path, so the subagent cannot Read it; its old lines come from this diff. Then start a subagent with Grep and Read only and this prompt:

   > Candidate sources (renamed, deleted or lost lines): <paths>. Their diff against the merge base (the removed lines start with `-`): <the diff output>. Candidate targets (new files): <paths>. First check that removed code reappears in a target; when none does, reply `no move` and stop. Else check by name, and report each hit with file:line and the failure: (1) an `export let` (a value that changes after load) that a consumer reaches through a copy — a generated object, a spread or a `const` that reads the value once — it keeps its first value; fix: export a getter function. A live ES re-export (`export { x } from`, `export * from`) keeps the binding and is no hit; (2) an object spread of a module or an object with `get`/`set` (`{ ...mod }`) — the spread reads each getter once and keeps a plain value, and a setter is lost; a hit only when a consumer needs the live value or the setter (an intended snapshot is no hit); (3) a context value read at module level (`const { x } = ctx` outside a handler) — keys filled later are undefined; (4) a fallback for a missing or removed export that returns another kind of value than the real export (a string, a Set, an object with methods); (5) an old path (each old path, and its base name without the extension) that a test, an import, a doc or a config still names. Say "clean" per item when there is no hit.

3. **Its result.** `no move` → row 1 says `move check: no move`. Each hit is a finding `F<n>`, marked `(move check)`, fixed or deferred with the rules of item 3 of "One round", and re-tested as item 2 says. A fix of a hit is a behaviour fix (it allows round 2). Row 1 says `move check: <n> hits, <n> fixed`.

### When to stop

Stop the loop after a round as soon as any of these is true. An early stop is the normal result:

- **Converged:** in this round, neither a reviewer that ran (Claude, Codex, or only one of them with `--code-review-engine=codex`) nor the move check fixed anything or found anything new. A finding that repeats an earlier deferred finding is not new.
- **Only deferrals left:** the round found problems but could fix none of them. They need a person; more rounds do not help.
- **No behaviour fix:** round 1 applied no finding that changed production behaviour: each applied fix changed only tests, comments or doc comments. Judge each fix from its diff hunk, not from its file name. A hunk that mixes a comment and code is a behaviour fix. When unsure, it is a behaviour fix.

**Hard cap: 2 rounds** (Claude, Codex, Claude, Codex). Never run a third. If round 2 still fixed something, stop anyway, say that the loop hit the cap, and list what round 2 changed, so the owner looks at it first.

**Stop at once and escalate** (report, do not continue):

- **Oscillation:** a reviewer undoes or argues against an earlier fix (its own or the other reviewer's). Report both versions and which one is in the tree. A person decides.
- **A test keeps failing:** the same test still fails after two fix attempts. Report it; do not keep patching.
@@END@@
@@IFNOT CODEX_IN_VERIFY@@
## Step 1 — Bug hunt (code-review loop, max 2 rounds)

The rule audit (Step 2) checks compliance, not logic. Run the bug hunt yourself; do not leave "run /code-review next" for the owner. It is a loop, because a round that rewrites a query or a branch changes the code that the next round reads.

1. Invoke the code-review skill: `Skill(skill: "code-review", args: "high --fix")`. You wrote this code, so do not review it inline yourself. With `--code-review-engine=claude-lean`, run the **Lean reviewer** below in place of this call.
2. The fixes it applied are not checked yet. List the files it touched (`git diff --name-only`). For each one, run the scoped tests (AGENTS.md, **Commands**, "Test (one file)") again. When it touched an entry point that an end-to-end test covers (a route, a handler, a public interface), also run the matching end-to-end test ("Test (end to end)"). Start each test row in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first. A command that is "not available yet" is skipped with that reason. Fix a failure before the next round, or undo the fix as item 3 says.
3. Record the round: findings fixed, findings deferred, files touched, re-test result. A finding with one clear small fix in a file that this branch changes is fixed now, also when the defect is older than this branch, and re-tested as item 2 says. A fix that makes another test fail is undone, and the finding is deferred with the reason "no clear fix". Exception: when that test checks the old, wrong behavior that the plan or the finding corrects, change the test to the right behavior and keep the fix. Each deferred finding names one reason: "needs a PO decision", "too large for this PR" or "no clear fix". A defect of another repo is never deferred: it follows the rule in ## Rules. Number each finding `F1`, `F2`, … in the order found.

### Move check (subagent, Grep and Read only)

In round 1 only, after the review of the round. The built-in review prompt does not name the move risks, so a subagent checks them; you wrote this code, so do not check it inline yourself.

1. **Move gate.** Run each command alone: `git merge-base @@BASE_BRANCH@@ HEAD` (record it as `<merge-base>`), then `git diff --find-renames --name-status <merge-base>`, `git diff --numstat <merge-base>` and `git ls-files --others --exclude-standard`. These read the committed, staged, unstaged and untracked work. A candidate is an `R` or `D` line of the name-status, or a new file (an `A` line or an untracked file) when the same diff has a changed file (in any folder) with 10 or more removed lines in the numstat. No candidate → row 1 says `move check: no move`, and the check ends.
2. **Subagent.** A candidate → first run `git diff <merge-base> -- <candidate sources>` (one call): a renamed or deleted source is gone from its old path, so the subagent cannot Read it; its old lines come from this diff. Then start a subagent with Grep and Read only and this prompt:

   > Candidate sources (renamed, deleted or lost lines): <paths>. Their diff against the merge base (the removed lines start with `-`): <the diff output>. Candidate targets (new files): <paths>. First check that removed code reappears in a target; when none does, reply `no move` and stop. Else check by name, and report each hit with file:line and the failure: (1) an `export let` (a value that changes after load) that a consumer reaches through a copy — a generated object, a spread or a `const` that reads the value once — it keeps its first value; fix: export a getter function. A live ES re-export (`export { x } from`, `export * from`) keeps the binding and is no hit; (2) an object spread of a module or an object with `get`/`set` (`{ ...mod }`) — the spread reads each getter once and keeps a plain value, and a setter is lost; a hit only when a consumer needs the live value or the setter (an intended snapshot is no hit); (3) a context value read at module level (`const { x } = ctx` outside a handler) — keys filled later are undefined; (4) a fallback for a missing or removed export that returns another kind of value than the real export (a string, a Set, an object with methods); (5) an old path (each old path, and its base name without the extension) that a test, an import, a doc or a config still names. Say "clean" per item when there is no hit.

3. **Its result.** `no move` → row 1 says `move check: no move`. Each hit is a finding `F<n>`, marked `(move check)`, fixed or deferred with the rules of item 3, and re-tested as item 2 says. A fix of a hit is a behaviour fix (it allows round 2). Row 1 says `move check: <n> hits, <n> fixed`.

**Stop the loop** as soon as any of these is true. An early stop is the normal result:

- **Converged:** the round fixed nothing and found nothing new. A finding that repeats an earlier deferred finding is not new.
- **Only deferrals left:** the round found problems but could fix none of them. They need a person; more rounds do not help.
- **No behaviour fix:** round 1 applied no finding that changed production behaviour: each applied fix changed only tests, comments or doc comments. Judge each fix from its diff hunk, not from its file name. A hunk that mixes a comment and code is a behaviour fix. When unsure, it is a behaviour fix.

**Hard cap: 2 rounds.** Never run a third. If round 2 still fixed something, stop anyway, say that the loop hit the cap, and list what round 2 changed, so the owner looks at it first.

**Stop at once and escalate** (report, do not continue):

- **Oscillation:** a round undoes or argues against an earlier round's fix. Report both versions and which one is in the tree. A person decides.
- **A test keeps failing:** the same test still fails after two fix attempts. Report it; do not keep patching.
@@END@@

### Lean reviewer (`--code-review-engine=claude-lean`)

With `--code-review-engine=claude-lean`, item 1 of each round is these steps, in place of the `Skill` call. The rest of the round (the re-test, the record, the second reviewer of the round when there is one, the move check, round 2 and the stop rules) stays as written. `<n>` is the round number; `<branch>` is the branch name with slashes as dashes.

1. **The patch.** Run `node .claude/scripts/review-patch.mjs --base <base> --out .plans/.code-reviews/<branch>-lean-<n>.patch`. It writes the diff against the merge base (the committed, staged, unstaged and untracked work, without `.plans/`) into that file and prints the changed files. Do not read the patch yourself. `0 files` → the Claude part of this round found nothing. An exit that is not 0, or a missing script → this round runs `Skill(skill: "code-review", args: "high --fix")` as its fallback, and the round log says `Claude: fallback (lean reviewer: <reason>)`.
2. **The reviewer.** Dispatch the `lean-reviewer` agent (Agent tool, `subagent_type: "lean-reviewer"`). The briefing has **only** these items: the plan file path (or `none`), the patch file path, the changed-file lines that the script printed, the `## Hard rules` section of `AGENTS.md` word for word, and "Follow your instructions and return your JSON." Do not describe the change, the fixes of an earlier round or what you think is wrong: the reviewer must not know the author's story. A missing agent, or an answer with no JSON block that has a `findings` list → the fallback of step 1, with that reason.
3. **Check each finding** against the code as `/apply-validation` does: VALID, PARTIALLY VALID or INVALID (a rejected finding), each with `file:line` evidence. A finding that repeats an earlier finding keeps its `F<n>`. Number the new ones after the last number and mark them `(lean)`.
4. **Fix the VALID and PARTIALLY VALID findings** with the rules of the record item of the round (fix now, defer with one reason, a defect of another repo). Then the re-test and the record items of the round run as written.
5. **The round line.** Write `Round <n>, Claude (lean reviewer): <f> findings, <k> fixed, <d> deferred, <r> rejected` in the round log: `<f>` is the number of findings in the reviewer's answer, `<k>` + `<d>` + `<r>` count the same findings (a finding that repeats an earlier one counts again, with its state now). A fallback round writes `Round <n>, Claude (lean reviewer): fallback (<reason>)` instead. The line goes into **Code review rounds** of the report word for word.

In round 2, step 1 writes the patch again (`-lean-2.patch`), so the reviewer reads the fixes of round 1.
@@IFNOT HAS_LINT_CHECK@@

**After the loop:** when the Commands table has no "Lint (check only)" row and the loop changed a file, run the "Lint" command once on the files the loop touched. When it changed a file, run the scoped tests of those files again ("Test (one file)"; start it in the background, Bash `run_in_background: true`, `timeout: 7200000`, and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first); a failure → fix it, as in the re-test item. The Step 2 lint row uses this lint output.
@@END@@

## Step 2 — Rule audit

A nested `AGENTS.md` loads by itself when you read a file in its folder and a `CLAUDE.md` with `@AGENTS.md` sits next to it; do not read it again. Read only a nested `AGENTS.md` of a touched folder that has no such `CLAUDE.md`. When `docs/code-conventions.md` exists, read it and check the changed code against it too. Check the post-review tree. Run the Grep and Read checks in parallel subagents if the scope is large; run all Bash commands yourself (subagents do not get the run's Bash permissions).

| # | Check | How |
| --- | --- | --- |
@@AUDIT_ROWS@@

- **Lint and format are check-only here.** @@LINT_CHECK_USE@@ and a format command that only checks. Give them the changed file paths when they take paths. Never run a command with `--fix` (or a script that runs one) in this step: an audit that changes files proves nothing. When the repo has only a fixing command, report "check-only command not available yet" and use the output of the lint run after the Step 1 loop. Judge by the exit code and the error count, never by the last lines of the output; search a long output with the Grep tool for the error marker of the linter.
- **One check, one place.** When a hard-rule row already covers a topic of a later row (for example secrets or contracts), the later row reuses that evidence and says so. Do not run the same check twice.

**Evidence gate.** A row is Pass only when you looked: name the files and lines, or the command and its counts. "Lint passed" does not prove a hard-rule row. An auto-fixed file gets the same audit.

### Secrets scan (subagent, Grep and Read only)

Start it as a background subagent at the start of Step 2, in the same message as the other subagents. Give it the list of changed files from Step 0 and Step 1:

> Search these changed files for secrets: <changed files>. Look for literal values assigned to names such as `password`, `secret`, `token`, `apiKey` or `api_key` (not type definitions); database, cache or service URLs that must come from config or the environment; PEM blocks, base64 key material and credential files; real customer data, real names, real addresses and private paths in fixtures, seeds and tests (fixtures use made-up data only). Ignore example env files that hold only placeholders, and type-only definitions such as `password: string`. Report each finding with its file path and line number, or say "clean" and list the files you searched.

Its result is the evidence of the Secrets row (or of the hard-rule row that covers secrets). Fix a finding that has one clear fix (move the value to config, replace the fixture value with a made-up one); put every other finding under **Open items**.

### Security pass (subagent, Grep and Read only)

Pick the checklists of `.claude/skills/skill-4-verify/security-checklist.md` from the changed paths:

| The change touches | Checklist |
| --- | --- |
| a query, a repository, a cache key, a background job, an export, a delete or a purge | A — Data isolation |
| a prompt, a retrieval query, or code that acts on model output | B — AI and model output |
| sign-in, sessions, tokens, cookies, an access check, a middleware, a rate limit | C — Authentication and access |
| a shell command, a raw query, a file path from the request, a URL that the server fetches, HTML output | D — Injection and files |

No row matches → the Security row is N/A, with "no changed path matches the security table". Otherwise start a background subagent in the same message as the secrets scan:

> You do a security review of a change. Read `.claude/skills/skill-4-verify/security-checklist.md`: the **Rules** section, the checklists <A/B/C/D>, and the **Output** section. Review these files and the code they call: <changed files>. Read the global guards and middleware before you claim that a check is missing, and quote them. Report only what passes the candidate gate (attacker, input, control, gap, victim, result). Return only the Output block.

Do not fix its findings automatically. A `confirmed` finding fails the Security row and goes in the **Violations** list. A finding that cannot name the attacker, the victim and the result is rejected. A `needs_validation` item does not fail the row: put it in the **Security: needs validation** block of the report (Step 3).

### Red flags — stop if you catch yourself doing one of these

- A row is Pass, but you did not read the changed files of that row.
- A hard rule is N/A without a reason, or Pass because lint passed.
- The secrets check is skipped because "this project has no secrets".
- A placement is accepted because "the plan put it there". The plan is not an exception to a rule.
- A file is left out of the audit because the Step 1 reviewer rewrote it. Its fixes are code like any other.
- A security finding is accepted that cannot name the attacker, the victim and the result.
- The Security row is N/A, but you did not check the changed paths against the table of the security pass.
- A test count comes from an earlier run, not from a run in this step.
@@IF MOD_TEST_REVIEW@@

## Step 2.5 — Test review
@@IF MOD_CODEX@@

**First, with any engine** (also `claude`, and before a fallback or a crash recovery): the check "An earlier Codex run" below (item 2 of "Test review on Codex"). An earlier verify session can have started a Codex test review that still writes; a resume never starts a new test review next to it. Then, with `--test-review-engine=codex`, go to "Test review on Codex" below and do not invoke the `Skill` call that follows here: that subsection runs it only as its fallback.
@@END@@

Invoke `Skill(skill: "test-review", args: "--fix --max-checks 3 --base <base> --plan <plan file>")` (leave out `--plan` when there is no plan file). It writes `.plans/.test-review/<branch-with-slashes-as-dashes>.md`. Carry its `## Summary for the PR` section into your report; `/skill-5-ship` and `/decision-sheet` read the file.

The **Tests** row fails when the summary lists a `POSSIBLE PRODUCTION BUG`, or a SURVIVED or MISSING item that `--fix` did not fix. Each such item also goes under **Open items**. A `Test review: OFF (<reason>)` summary fails the row with that reason.

After its `--fix`, run the scoped tests and the check-only lint again for the test files it changed.
@@IF MOD_CODEX@@

### Test review on Codex (`--test-review-engine=codex`)

With `--test-review-engine=codex`, run the test review on Codex (items 1–6) in place of the `Skill` call above; any fallback runs the Claude test review as written above, and the Tests row names the engine. `<report>` = `.plans/.test-review/<branch-with-slashes-as-dashes>.md`. The check "An earlier Codex run" of item 2 runs first, before item 1 (see the start of this step).

1. **Find the CLI.** Use the `<codex>` of Step 1 item 4.1 when it ran; else run it now (`command -v codex`, else `test -x ~/.local/bin/codex`, then `<codex> login status`). Missing or not logged in → fallback `codex not available`. `ls .codex/skills/test-review/SKILL.md` fails → fallback `no Codex test-review skill`.
2. **Before.**
   - **An earlier Codex run.** `<marker>` = `.plans/.test-review/<branch-with-slashes-as-dashes>-codex-started.txt`. When `<marker>` exists and holds no line `ended` (Grep it): an earlier verify session started Codex and stopped before the Codex call returned, so that Codex can still write. Stop the step before any crash recovery or edit, with `test-review: an earlier Codex run did not end (<marker>)` (in a pipeline run, `BLOCKED: test-review (an earlier Codex run did not end)`, and under `## Diagnosis`: check that no `codex exec` of this worktree still runs, stop it by its PID when one does, delete `<marker>`, then Resume). Else go on. Right before item 3, write `<marker>` with the Write tool (one line: `started`; when `<marker>` exists, Read it first, because the Write tool refuses to overwrite a file that this session did not read). When the Bash of item 3 returns (any exit, also a timeout), write `<marker>` again with the line `ended`, before items 4 and 5.
   - **An old report.** When `<report>` exists and has a `## Revert check in progress` section, do the crash recovery of `test-review` Step 0 first (Edit tool; a hash that differs stops the step as that rule says). Then, when `<report>` exists, copy it aside (`cp <report> .plans/.test-review/<branch-with-slashes-as-dashes>-before-codex.md`) and write `<report>` empty with the Write tool (Read it first), so only this Codex run can fill it.
   - **The tree mark.** `git rev-parse HEAD` (record it); `git status --porcelain --untracked-files=all` (record the list); `git hash-object -- <path> …` for every listed path that exists (for a rename line, the new path), and for each production file of the diff (`git diff --name-only <base>...HEAD` that is not a test path of test-review Step 2). Record the hashes. This covers a file that was already changed before Codex starts, a delete and a rename. For the protected folders also run `git status --porcelain --ignored --untracked-files=all -- .claude .vscode .codex` (it lists gitignored files there too, for example `.claude/settings.local.json`) and `git hash-object` of each listed file: the hash shows a change without printing the content.
3. **Run** as a background Bash with `timeout: 3600000`: `mkdir -p .plans/.test-review`, then:
   ```bash
   <codex> exec --sandbox workspace-write -c sandbox_workspace_write.network_access=false -c "sandbox_workspace_write.writable_roots=[\"$HOME/.cache/claude-check-slots\"]" -o ".plans/.test-review/<branch-with-slashes-as-dashes>-codex.txt" "Use the test-review skill from this repository (.codex/skills/test-review/SKILL.md) and follow it exactly. Arguments: --fix --max-checks 3 --base <base> --plan <plan file>. Read the skill file first." </dev/null
   ```
   The writable root lets the "Test (one file)" row of a revert check write its ticket in the test line; it is the only folder outside the worktree that Codex may write, and the network stays off. Leave out `--plan <plan file>` when there is no plan file, as the `Skill` call above does. Keep `</dev/null`. Do not edit a file while it runs.
4. **Fallback cases.** A non-zero exit, a timeout, output that mentions a quota, a usage limit, a rate limit or billing, a `<report>` that is still empty or has no `## Summary for the PR`, a `Test review: OFF (…)` summary, or any revert check marked `INVALID (sandbox: …)` → first item 5, then run the Claude test review (the `Skill` call above; it writes `<report>` again; the tests that Codex added stay in the tree, and the Claude review reviews them as tests of the branch, like any other test of the diff). After it returns, write `test-review engine: codex → claude (<reason in a few words>)` in the Tests row evidence of this step's report (not in `<report>`, which the Claude test review owns); `skill-auto-pipeline` copies that line under `## Test review` of the run report.
5. **Hook checks** (Codex runs no Claude hooks). A `## Revert check in progress` section in `<report>` (a timeout in the middle of a revert check) → do the crash recovery of `test-review` Step 0 with the Edit tool; a hash that differs → stop as that rule says. Then: `git rev-parse HEAD` must equal the recorded value (no commit). Run both `git status` commands of item 2 and `git hash-object` again for the recorded paths and the new ones: a path that is new, gone, or has another hash is allowed only when it is a test path of test-review Step 2 or a file under `.plans/.test-review/`; a path under `.claude/`, `.vscode/` or `.codex/` is never allowed, and neither is a path that matches a `rules.protectedPaths` glob of `.claude/bootstrap.json` (read the list; the glob form is the one of the Claude path rules). A failed check → the Tests row fails with the paths, and the step reports `test-review: codex changed <paths>` (in a pipeline run, `skill-auto-pipeline` sets `FAILED: test-review` with the paths under `## Diagnosis`). Never undo the change, and do not run the fallback after a failed check.
6. **Record** `test-review engine: codex` in the Tests row evidence; then continue with the rules after the `Skill` call (the Tests row rules, the scoped tests and the check-only lint of the changed test files).
@@END@@
@@END@@

## Step 3 — Report

Start with:

> **TLDR:** 1–3 plain sentences: what changed and the one thing to check first.
>
@@IF HAS_REPOS_UNDER_TEST@@
> **Versions**: @@REPOS_UNDER_TEST_HEADER@@. <a warning for each branch that differs from the expected branch>
>
@@END@@
> **Suggested review order** (most important first):
> 1. `path/file` — why it matters

Rules for the review order:

- List only files in the verified scope: the Step 0 files plus the files Step 1 touched. Do not add other files.
- Rank by importance, not by name or folder: the code that the hard rules protect first, then contracts, data and migrations, then services and queries, then controllers, handlers and UI, then tests, then wiring and registration edits last.
- One line per file, with a short reason. Group closely related files on one line (for example a model and its spec) when it keeps the list short.
- Files that a reviewer's fixes rewrote (Step 1 and later) rank above equal files that the author wrote, because nobody has read them yet. Mark them `(auto-fixed)`.
- Put each file with a Fail in the table at the top.

Then the table:

| # | Check | Result | Evidence |
| --- | --- | --- | --- |
@@IF CODEX_IN_VERIFY@@
| 1 | Code review | Pass/Fail | `engine: claude \| claude-lean \| codex \| codex → claude in round <n> (<reason>)`; rounds, fixed, deferred, re-test result; per round `Codex ON: <n> VALID, <n> fixed, <n> deferred` or `Codex OFF: <reason>`; the Codex report path (`.plans/.code-reviews/<branch-with-slashes-as-dashes>-codex.md`) when a round ran Codex; `move check: <n> hits, <n> fixed` or `move check: no move` |
@@END@@
@@IFNOT CODEX_IN_VERIFY@@
| 1 | Code review | Pass/Fail | `engine: claude \| claude-lean`; rounds, fixed, deferred, re-test result; `move check: <n> hits, <n> fixed` or `move check: no move` |
@@END@@
| 2–@@AUDIT_LAST@@ | (as above) | Pass/Fail/N/A | files and lines, or command and counts |

@@IF CODEX_IN_VERIFY@@
Codex OFF does not make row 1 Fail.

Then **Code review rounds** (per round one line for Claude, with `claude-lean` the `Round <n>, Claude (lean reviewer): …` line, and one line for Codex: ON with its counts and the report path, or OFF with the reason; then why the loop stopped: converged, only deferrals left, no behaviour fix, hit the cap, or escalated), **Findings**, **Violations** (file, line, what is wrong, the fix, and whether you fixed it), and **Open items**.
@@END@@
@@IFNOT CODEX_IN_VERIFY@@
Then **Code review rounds** (one line per round, with `claude-lean` the `Round <n>, Claude (lean reviewer): …` line, and why the loop stopped: converged, only deferrals left, no behaviour fix, hit the cap, or escalated), **Findings**, **Violations** (file, line, what is wrong, the fix, and whether you fixed it), and **Open items**.
@@END@@

- **Findings:** every code-review finding of every round, numbered `F1`, `F2`, … in the order found: `F<n>. file:line — one-line gist — fixed | deferred | decided (<by whom>) | other repo (<repo>)`. Keep the numbers when you report again, so that "F3" means the same finding in the report, the PR and a follow-up chat.
- **Security: needs validation:** when the security pass returned `needs_validation` items, one line per item below the table: its title, the missing fact, and who can answer it. These items are questions for a person, not failures. Leave the block out when there are none.
- **Open items:** the deferred findings (by their `F<n>`), the `needs_validation` items, each `owner gate: AI output` or `BLOCKED — AI output` line of the test summary (the report's `## Tests` section, from the test step), word for word, and the decisions for the owner. Write each decision as `Question N: <title>` in ASD-STE100: the facts, one example step by step, Option A (recommended) and Option B, and why A. The owner answers with a reply like "1A 2B", so the text must make sense without this session.

After any fix in this step, run the scoped tests and the check-only lint for the touched files again. Do not start the Step 1 loop again for rule fixes.

The step is complete only when rows 1–@@AUDIT_LAST@@ are Pass or N/A, and each N/A has its reason. @@AUDIT_NA_RULE@@ Otherwise report what is left and stop.
@@IF MOD_STEP_GATE@@

When the step is complete, run `bash .claude/scripts/workflow-complete-step.sh <plan-basename> verify` (`<plan-basename>` without `.md`).
@@END@@

Next: `/skill-5-ship` (only when the owner asks, or in "to PR" mode).
