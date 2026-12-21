---
name: skill-3-test
description: Test step of the workflow (step 3). Writes the tests the plan asks for that are still missing (end-to-end tests are mandatory for each new or changed endpoint), then runs separate scoped run → diagnose → fix loops for unit tests, end-to-end tests and lint until they pass, and ends with one full-suite run as evidence. Use after /skill-2-implement; /skill-auto-pipeline calls it unattended.
argument-hint: "[plan file | pattern | all] [--unattended] [--report <report .md> --base <base>] [--after-codex]"
---

Test: $ARGUMENTS

You run the **Test** step: `/skill-1-plan` → `/skill-2-implement` → `/skill-3-test` → `/skill-4-verify` → `/skill-5-ship`.

## Rules

- **Commands come from the repo.** Use only the commands in `AGENTS.md`, section **Commands**, and the scripts in @@MANIFESTS@@. If a check has no command yet, write "not available yet". Never invent a command.
- **Run commands bare:** one command per call, no pipes, `&&`, `tee`, redirection or heredocs. Headless runs auto-deny compound commands. Read the failures from the command output itself. When the output is too long to read, search it with the Grep tool, not with a pipe. Never run a suite again only to find its failures.
- **Command rows.** This skill names rows of the `AGENTS.md` **Commands** table: "Test (one file)", "Test (full)", "Test (end to end)", "Lint", "Lint (check only)" (only some repos have it) and "Format". A row that says "not available yet", or that the table does not have, has no command: write "not available yet" for that check and do not invent one.
- **Test data.** @@TEST_DATA_RULE@@
- **Unattended** (`--unattended`, set by `/skill-auto-pipeline`): never use AskUserQuestion. When this skill says "ask", write the question in the summary as an open question instead. `/skill-auto-pipeline` also passes `--report <report> --base <base>`: Step 3 then records each green full run with `suite-mark.mjs`. Without `--report`, run no `suite-mark` command. `--after-codex` is set by `/skill-auto-pipeline` after a Codex Test step fell back: see **After a Codex fallback**.
- Do not run `git add`, `git commit` or `git push` here. The pipeline commits.

@@REPORTING_RULES@@

## Step 0 — Scope

- A plan file: read its **@@PLAN_TESTS@@** section (unit tests, end-to-end tests, harness constraints, AI output), its **Browser test** section and its **@@PLAN_VERIFY@@** section. That is the scope.
- A pattern: test only the matching files.
- `all`: every test command the repo has.
- Nothing: use `git diff --name-only <base ref>...HEAD` (`<base ref>` is `origin/<base>` when `--base` is given, else `@@BASE_BRANCH@@`) and `git status --porcelain`. If the scope is still unclear, ask (interactive) or test the changed packages (unattended).

## After a Codex fallback

Only with `--after-codex` and `--report`.

1. Run `node .claude/scripts/codex-step.mjs open --report <report>`. Exit 1, exit 2 or a denied call → write the summary line `after codex: full step (<its line>)` and run this skill as written.
2. Exit 0 → first add the Timeline line `after codex: partial <n>` (`<n>` from its `attempt: <n>` line) with `node .claude/scripts/run-report.mjs timeline --report <report> --line "after codex: partial <n>"`. Then the passed files of the Codex scoped run count as run (its `codex scoped:` line is their evidence). Step 1 runs as written. The scope of Step 2 is the printed open files plus the test files that this session writes for the plan. The launcher's gate already ran each open file once outside the Codex sandbox; the files that passed there are not printed. An end-to-end open file (`sandbox` or `failed`) runs with "Test (end to end)" and its file filter (that row "not available yet" → the file goes to the summary as `not run: no Test (end to end) command`, as Step 3 item 1 says); any other file runs with "Test (one file)".
3. Step 3: in place of the Scoped gate, run "Test (one file)" once with the open unit test files and this session's new test files (none → no run), and write the Timeline line `test step: after codex — <k> open files, <counts>; codex scoped: <n> test files`. When this session changed any other file (a code file, a test helper, another test file, a lint fix of the Codex lint lines that `phase-implement-test.md` asks for before this skill), run the Scoped gate of `unit-suite.md` as written instead: the Codex run was on another tree.
4. The summary copies the `codex scoped:` line and the printed `- base failure:` and `- flaky:` lines (under Open items, with `(not from this change)`).

A resumed or later session runs item 1 again: `open` then says `full: partial step ran before`, and the skill runs as written (an earlier session may have changed the tree).

## Step 1 — Write the missing tests

- `/skill-2-implement` writes the unit tests with each step. Here, compare the plan's **@@PLAN_TESTS@@** section with the test files, and write only the missing ones. Write the end-to-end tests here.
- When `docs/code-conventions.md` exists, read it before you write a test. It holds the project's code conventions.
@@IF HAS_TEST_HARNESS_DOC@@
- Put tests where the package's existing tests are. Follow their pattern. If the package has no tests yet, follow the pattern the plan names. `@@TEST_HARNESS_DOC@@` lists the traps of the test harness. It loads by itself when you read a file in its folder and a `CLAUDE.md` with `@AGENTS.md` sits next to it: before you write or debug an end-to-end test, read one file in that folder. When no such `CLAUDE.md` sits next to it, or the folder has no other file, read `@@TEST_HARNESS_DOC@@` itself.
@@END@@
@@IFNOT HAS_TEST_HARNESS_DOC@@
- Put tests where the package's existing tests are. Follow their pattern. If the package has no tests yet, follow the pattern the plan names. A nested `AGENTS.md` of the test folder, if there is one, lists the traps of the test harness. It loads by itself when you read a file in its folder and a `CLAUDE.md` with `@AGENTS.md` sits next to it: before you create a test file there, read one file in that folder. When no such `CLAUDE.md` sits next to it, or the folder has no other file, read the `AGENTS.md` itself.
@@END@@
@@IF HAS_HTTP_API@@
- **End-to-end tests are mandatory for each new or changed endpoint** when the project has an HTTP API. Each endpoint gets tests for: success, a validation error, 401 and 403 for each role that the plan's access rules name, 404 for a missing or foreign resource, and, when the project is multi-tenant, a request from another tenant that gets no data. Use the shared test helpers that the existing end-to-end tests use. When the repo has no end-to-end command yet ("Test (end to end)" is "not available yet"), write the cases as an open question, not as skipped tests.
@@END@@
- **Hard rules need a negative test.** When the change touches a hard rule in `AGENTS.md` (@@HARD_RULE_TITLES@@), add a test that fails when the rule breaks. A test that only checks the happy path is not enough.
@@IF HAS_RULE_TESTS@@
- **The tests this project needs for its rules** (when the change touches the rule):
@@RULE_TESTS@@
@@END@@
- **Contracts:** a contract change needs a test that accepts a valid sample and rejects an invalid one.
- Do not change an existing test to make it pass unless the plan changes that behavior. Say which tests you changed and why.
- For each new test, ask: would it still pass if the feature were not built? If yes, rewrite it.

## Step 2 — Fix loops (scoped)

Run only the tests in scope. Never the full suite inside a loop. Each loop below has its own circuit breaker: **the same test (or lint error) still fails after 3 different fixes → stop that loop and report it** (interactive: ask the owner; unattended: an open question in the summary).

**Check that a scoped run ran only the scoped files.** Read the file list or the file count in the output. A wrong pattern can silently run every file, or none: 0 tests ran is a failure of the command, not a pass.

### Sort each failure by layer

Every failure in this skill (a scoped loop or the evidence gate) gets one layer before you fix anything. Write the layer next to the failure in the summary.

| Layer | Sign | Action |
| --- | --- | --- |
| Test | A wrong assertion, selector, mock or wait in the test code; the expectation differs from the plan or the contract | Fix the test code, then run that test again. Never change an expected value that the plan, a contract or a hard rule gives |
| Test data | A missing or wrong fixture, seed, factory or account; data that another test made; a leftover from a failed run | Fix the fixture or the setup, then run again |
| Frontend | The screen or client code is wrong while the data it gets is right | In the plan's scope: fix the code. Outside it: keep the test failing and record a defect with the expected result, its source and the file:line |
| Backend | The server, API or data code gives a wrong answer (status, field, scope) | In the plan's scope: fix the code. Outside it: keep the test failing and record a defect with the expected result, its source and the file:line |
| Environment | A service that is down, a port in use, a missing env value, a rate limit, a crash with a signal | Fix the cause (start the service, set the value), then run again. Never add a pause or a retry to the test code |

- **A failure in a file this change did not touch is a regression from this change until you show otherwise.** First check the shared code, fixtures and helpers that the change touched. Call it "not from this change" only with evidence, for example the same failure on `<base ref>` (`origin/<base>` when `--base` is given, else `@@BASE_BRANCH@@`) without the change.
- In a pipeline run (`--report`), the evidence is `codex-step.mjs sort`: before the first fix of a test file that still fails, run `node .claude/scripts/codex-step.mjs sort --worktree . --base origin/<base> --file <file> …` once with each still-failing unit test file (an end-to-end file stays in the end-to-end loop; no own diff filter: the sort says `in the change` for a file of the change and runs nothing for it), in the background (Bash `run_in_background: true`, `timeout: 7200000`), and wait with `node .claude/scripts/check-slot.mjs wait <its output file>`. The wait shows only the last 40 lines: read the result lines (`^- `) of the whole output file with the Grep tool. A file with no result line stays a failure. `- flaky:` and `- base failure:` lines are not from this change: no fix; copy them to the summary under **Open items** with `(not from this change)`; they do not fail a loop or a gate. A `- failed:` line is from this change: fix it. The command is denied or exits 2 → the failure stays a failure, as without the command.

### 2a — Unit tests

1. Run the scoped command (AGENTS.md, **Commands**, "Test (one file)") with the test files in scope. If that row is "not available yet": with `--report` (a pipeline run), run no unit test here and write `scoped run: none (no Test (one file) command; the batch suite covers it)` in the summary; without `--report`, run "Test (full)" once and treat it as the scoped run, and say so in the summary. Start the row in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first.
2. All pass → 2b.
3. A failure → read every failure from the output of that run (do not run it again to find them). Read the test and the code it tests. Sort it by layer (the table above) and do the action of that layer. Run the same command again.

### 2b — End-to-end tests

Run this loop when the scope has end-to-end tests (a new or changed endpoint, or a plan that lists them). Start the local services first when the end-to-end tests need them.

1. Run "Test (end to end)" for the scoped files only, with the file filter the runner has. When the row is "not available yet", say so and skip this loop.
2. All pass → 2c.
3. A failure → the same diagnose → fix → run cycle as 2a.

### 2b.1 — AI output

Run it when the plan's **@@PLAN_TESTS@@** section has an **AI output** subsection that is not "None".

1. Start the local services with the real AI, as the run notes or the profile notes say. A unit test with a mocked AI answer does not count here.
2. Run the AI step at least 3 times on the reference case that the plan names (through the screen or the API, the same way a user starts it).
3. Measure each run as the plan says (for example the words of each field, the language, internal values such as `snake_case` names or enum values), and write the table: field, old value, limit, run 1, run 2, run 3.
4. A run over a limit or with an internal value is a defect inside the plan: fix it (the prompt, the output clean-up or the screen, in the repo that owns it), then run the 3 runs again. At most 3 rounds; after that it is an open point, and the line is not met.
5. The real AI cannot run (no key, the service is down) → stop and report `BLOCKED — AI output (<reason>)`. "Not checked" is not a result.
6. The plan's AI output subsection says that the owner runs the check (an owner gate, for example "a headless run cannot call the AI") → do not run items 1–5 and do not stop. Report the line `owner gate: AI output — <the reason from the plan>` and continue with the next step.

### 2c — Lint and format

@@IF HAS_LINT_CHECK@@
1. Run the "Lint" and "Format" commands on the changed files (a command that fixes files is fine in this step). Then run the "Lint (check only)" row (`@@LINT_CHECK_CMD@@`): its exit code is the result.
@@END@@
@@IFNOT HAS_LINT_CHECK@@
1. Run the "Lint" and "Format" commands on the changed files (a command that fixes files is fine in this step). When the Commands table has a "Lint (check only)" row, run it after the fix: its exit code is the result.
@@END@@
2. **Judge by the exit code and the error count, never by the tail of the output.** A long output can bury an error under many warnings. Search it with the Grep tool for the error marker of the linter. Exit 0 → go on.
3. Lint errors (not only warnings) → read them from that output, fix the code (never the lint config), and run the lint command again.
4. **After any lint fix, run the scoped tests of 2a and 2b again once.** A lint fix can break a test. A failure → back to that loop. Step 3 runs the evidence gate.
@@IF HAS_BROWSER_TEST@@

## Step 2.5 — Browser test

Run it when the plan has a **Browser test** section that is not `None`. Unit tests pass first (Step 2). Then it is required: "skipped" is not a result. When it cannot run (a service is down, the new code does not start, an account is missing), stop and report `BLOCKED — browser test (<reason>)` (in round 2, item 5 decides) (interactive: tell the owner). A plan that needs no browser test says `None — <reason>` in its section; only that skips this step.

Call the skill's scripts with the home folder written out, for example `node /Users/ana/.claude/skills/browser-usability-test/scripts/<file>.mjs` (not `~` and not `$HOME`; `QA_*=` variables in front when needed), as bare commands: the run's allow rules match that form. Click flows (a script you write in the scratchpad) run through the skill's runner, `node /Users/ana/.claude/skills/browser-usability-test/scripts/run.mjs <absolute path>/flow.mjs`, never as `node flow.mjs`. A headless run can click: "cannot click" is not a reason for `BLOCKED`. A refused command is, with the exact command quoted. Run scripts write only into `QA_DIR`, never into this tree.

0. **The API on the same base.** When the plan's **Base** is `sprint/<name>`, the backend must run the same sprint branch, or the test checks an API that lacks the new fields. Run `node /Users/ana/.claude/skills/browser-usability-test/scripts/sprint-api.mjs sprint/<name>` in the foreground (Bash `timeout: 600000`). It starts the backend of `origin/sprint/<name>` in its own worktree on port 3101 and prints `QA_API_URL=<url>` as its last line. Then pass `QA_WEB_BASE=sprint/<name>` and `QA_API_URL=<url>` to every script of the run. Exit 2 (the backend has no `sprint/<name>`) is `BLOCKED — browser test (backend has no sprint/<name>)`. A `develop` base needs no step 0.
1. Read `~/.claude/browser-usability-test/projects/@@BROWSER_TEST_PROJECT@@/notes.md` (the profile is `@@BROWSER_TEST_PROJECT@@`). It says how to start the new code next to the app on @@APP_URL@@ (the old code), which accounts to use, and which test data writes are allowed. Also read the flow library (`~/.claude/browser-usability-test/projects/@@BROWSER_TEST_PROJECT@@/flows/`, reusable sign-in, test-data and compare scripts): the `flows` list that `profile.mjs resolve` prints, and its `INDEX.md`.
2. Start the new code from this tree as the notes say, in the background. Name the helper before you wait for it. A temporary config file the notes add is deleted in step 6 and is never committed.
3. Run the `browser-usability-test` skill on the routes and siblings of the plan's **Browser test** section: the old code on @@APP_URL@@ and the new code, with the same account, width and data. Answer its questions from here, so it never stops:

   | It wants to ask | Answer |
   | --- | --- |
   | Which account or tenant | The profile notes; make new test data only as they allow |
   | May I write test data | Yes, where the profile notes allow it; nowhere else |
   | Which siblings to compare | The plan's **Siblings** line |
   | Should I fix a finding | Item 4 below decides |
@@IF HAS_TICKETS@@
   | Post pictures on the ticket | No, not here: `/skill-5-ship` does it. Take the before/after pairs it needs now: one `changeShot` pair (old code, new code) for each view the plan changes |
@@END@@
@@IFNOT HAS_TICKETS@@
   | Post pictures on a ticket | No. This project posts no ticket evidence; the report page is the evidence |
@@END@@
   | Where the report page goes | Set `QA_RUN_SLUG=<plan slug>` when you run `compare.mjs`: one page per run, so parallel runs on the same route do not overwrite each other. |
   | A design choice (siblings disagree) | Do not pick. Write it as an open question |

   Rules for every run:
   - **Real AI.** An AI request runs as it does for a user. Mock an AI answer only to force an error or an empty state (for example a "too large" answer); never for the normal answer.
   - **Two widths.** Each changed screen at 1440 px and at 390 px with touch (phone). A text, a box or a button cut off or wider than the screen at 390 px is a finding.
   - **Same in every place.** When the plan's **Browser test** section has a "Same in every place" table, make a new item in every place and in every way the table names, and fill each cell with what the screen and the API show. A cell that differs from the others is a finding.

   **Run the test in the browser-tester agent.** You do items 1, 2, 4 and 6. Item 3 runs in a new browser-tester agent (Agent tool, `subagent_type: "browser-tester"`, in the foreground), one per round. Its brief has: the path of the skill to follow (`/Users/ana/.claude/skills/browser-usability-test/SKILL.md`, with the home folder written out as in the command rules above), the `notes.md` and `flows/` paths of item 1, the URL of the new code from item 2, and the URL of the old code (@@APP_URL@@) only when the compare mode has the old code, the plan's Browser test section in full, and the scope of this call (routes, siblings, widths and compare mode: from the plan's Browser test section, unless the caller's own rules change them, for example the fast lane or a PR follow-up), the changed files: the output of `git diff --name-status <base ref>...HEAD` plus the files of `git status --porcelain` (`<base ref>` as in Step 0 — Scope), the command rules above (full home path, `run.mjs`, files only in `QA_DIR`), the answer table, the Rules for every run, the plan slug (for `QA_RUN_SLUG` and the replay folder), and from round 2 on the report, `items.json` and `QA_DIR` of the round before, with only the findings to retest (the fixed ones and the ones still open) and the items that round 1 listed as not tested, and, in a repair round, the replay path, its `result.json`, its `broken`, `not decided` and `no replay` lines, and the routes and widths with no replay entry. When the browser-tester agent is missing (the Agent call says the type is unknown), run the round in a general-purpose subagent with `model: "sonnet"` and the same brief, and say so in the summary: `browser-tester missing; general-purpose fallback, no budget`. The not-tested list is a rule of the agent file, so the fallback may leave it out. It tests and reports; it changes no file of this tree. It saves a script that another run can use into `flows/` and updates `flows/INDEX.md`, as the skill says (`auto-pipeline.sh` gives a pipeline run that folder with `--add-dir`). For the answer-table row "Should I fix a finding", it fixes nothing and reports each finding with its item-4 class (inside the plan, sibling place, another repo, outside the plan). You fix the findings (item 4), then start the next round (item 5) with a new subagent. You count the rounds. When the subagent reports a refused command, run that round yourself and say so in the summary.

4. For each finding:
@@IF HAS_TICKETS@@
   - **Inside the plan** (or a "Done when" line of its ticket): fix it now, without asking. Add a unit test when one can catch it, run the scoped tests again, and the next round's subagent retests that screen.
@@END@@
@@IFNOT HAS_TICKETS@@
   - **Inside the plan:** fix it now, without asking. Add a unit test when one can catch it, run the scoped tests again, and the next round's subagent retests that screen.
@@END@@
   - **The same defect in a sibling place:** fix it when the plan covers that place; otherwise follow the bullet "Outside the plan, with one clear small fix" below.
   - **A defect of another repo** (wrong data, a missing field, a wrong error from an API or a shared part this repo does not own): never work around it in this repo. Follow the hard rules in `AGENTS.md`, and list it with its evidence (the request and the answer) as `other repo (<owner/repo or unclear>)`. In a pipeline run, `.claude/skills/skill-auto-pipeline/defects.md` ("Defects in other repos") makes it a ticket.
   - **Outside the plan, with one clear small fix** in a file or on a screen that this branch changes (also an older defect, and a finding at 390 px): fix it now, as a finding inside the plan. A fix that makes another test fail is undone, and the finding stays open with the reason `no clear fix`. Exception: when that test checks the old, wrong behavior that the plan or the finding corrects, change the test to the right behavior and keep the fix.
   - **Any other finding outside the plan** stays open with one reason: `needs a PO decision`, `too large for this PR` or `no clear fix`.
5. Repeat the browser test on the changed screens until no finding inside the plan is open and the tester's `notTested` list has no item the tester could test, at most 2 rounds. Findings still open after round 2 go to the summary as open points, each with its reason from item 4 (or "still failing after 2 rounds"). **Round 2 starts with the replay.** When round 1 reported `replay: <path>`, run `QA_RUN_SLUG=<plan slug> QA_APP_URL=<URL of the new code> node /Users/ana/.claude/skills/browser-usability-test/scripts/replay.mjs run <path> --items <items.json> --retest <the fixed findings and the ones still open>` in the foreground (Bash `timeout: 600000`; add `QA_API_URL=<URL>` when the notes start a new API too). A `fixed` line needs no agent. Open the after shots of each `look:` line and set its result, as section 8 of the skill says. A `still failing` line is a finding still open. A `new failure` or `log` line is a new finding (a side effect of a fix): add it to items.json (for a `log` line, read the log file that its `log:` line names after `→`), and item 4 applies. Then run `compare.mjs <items.json>` with `QA_RUN_SLUG=<plan slug>` and `QA_DIR=<the QA_DIR of round 1>`, plus `--dir=<qaDir>` for each other `qaDir` of `replay.json` (the replay retakes the shots there). A browser-tester agent runs round 2 only when the output has a `broken`, `not decided` or `no replay` line, a route and width of the plan or a screen that a fix of item 4 changed has no replay entry (`covered` in `result.json`). Its brief has only those items (a repair round). After a repair round packs again, run the replay once more with `--retest <the findings of the repaired scripts>` (no AI) and read its finding lines. The replay and its repair round are one round. An output with no `replay:` summary line, or exit 2 (no replay set, a removed folder, an old skill folder without `replay.mjs`): round 2 is an agent round as before.
   The `notTested` items start no round and stay report notes (a browser, a theme with no toggle, no sibling comparison, or a missing account). A not-tested item is not a finding: item 4 does not fix it. Items still not tested after the last round go to the summary's Browser test line as `incomplete: <k> items not tested`, each item listed, and one line per item under the summary's open points. A finding fixed after the last round gets one more replay (as above, with `--retest <that finding>`, no agent; it is not a round): a `fixed` finding line (and, with shots, the after shots look right) → fixed and retested; any other line, no summary line or no replay set → `fixed, not retested`, never as passed. A side effect has no finding id on a replay step, so it stays `fixed, not retested`. A `new failure` or `log` line of that replay is an open point (`side effect of the last fix`).
   A round that could not test (the server did not start, the account was missing) does not count as a round: fix the setup and try once more. Round 1 that still cannot test: stop with `BLOCKED — browser test (<reason>)` as the start of Step 2.5 says. Round 2 that still cannot test: no BLOCKED; the results and findings of round 1 stay, and each retest of that round is an open point `not retested (<reason>)`. A refused command keeps the rule of item 3 (run that round yourself).
6. Stop the server and delete the temporary files of step 2 with the skill's `scripts/cleanup.mjs` (full path, as above; it removes the `vite.qa.config.*` files and `node_modules/.vite-qa-*` caches of this tree, and lists other untracked files a script may have left). Keep the report page link.
@@END@@

## Step 3 — Evidence gate

**No claim without a fresh run.**

1. Run each full test command once per tree state, not scoped (AGENTS.md, **Commands**, "Test (full)", and "Test (end to end)" when the plan's **@@PLAN_TESTS@@** section lists end-to-end tests, the plan's **@@PLAN_VERIFY@@** lists the command, or the change adds or changes an end-to-end test or an entry point that one covers). A row that is "not available yet" is reported as such. Start each full command in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: a foreground call stops at its 10-minute limit, and a full suite can take longer. The row waits in the test line first; its line `[check-slot] in line: <a> tickets ahead … waiting…` is not a failure, and the wait counts toward the 2-hour limit.
   **Unit suite in a pipeline run** (only when `--report` is given): read `.claude/skills/skill-auto-pipeline/unit-suite.md`, section `## Unit-suite runs`, and run its Scoped gate with `<gate>` = `test step`, in place of "Test (full)". "Test (full)" does not run in a pipeline run: the plans dashboard runs it as a batch on the tip of the base branch after the merge. A Scoped gate with 0 test files runs nothing and writes `test step: no scoped tests — <line 1>; no test: <list> (the batch suite covers them)`. When the gate falls back, it runs no suite (its item 3). "Test (end to end)", and a run without `--report`, stay as written in this item.
   **Suite marks** (only when `--report` is given):
@@IF HAS_VERSION_BUMP@@
   - Right before the full command, run `node .claude/scripts/suite-mark.mjs start <suite> --report <report> --base origin/<base> --version-file @@CHANGELOG_VERSION_FILE@@` (`full` for "Test (full)", `e2e` for "Test (end to end)").
@@END@@
@@IFNOT HAS_VERSION_BUMP@@
   - Right before the full command, run `node .claude/scripts/suite-mark.mjs start <suite> --report <report> --base origin/<base>` (`full` for "Test (full)", `e2e` for "Test (end to end)").
@@END@@
   - Do not edit a file while a full command runs.
   - Right after the command passed (its whole output read, 0 failed), run `node .claude/scripts/suite-mark.mjs record <suite> --report <report>`. Exit 0 → summary line `suite mark: <suite> recorded (<n> files)`. Exit 2 → summary line `suite mark: <suite> not recorded (<its output>)`; the run goes on (a later gate then runs the suite, because `check` exits 2).
   - A failed run, and a pass only through the item 2a retry of infra failures, record nothing: never run `record` after them; write `suite mark: <suite> not recorded (failed run)` or `suite mark: <suite> not recorded (passed through a retry)`. Their pending mark stays until the next `start` replaces it; no mark of the suite exists (the `start` deleted it), so a later `check` exits 2. A fix after a pass changes the tree; item 2a then runs the full commands again, each with its own `start` and `record`.
2. Read every failure from that output; do not run the suite again to find them. Sort each one by layer (Step 2, "Sort each failure by layer"). Search a long output with the Grep tool for the failure markers: ` FAIL ` and `✗` or `×` lines (Vitest, Jest), `✘` and `<n> failed` lines (Playwright), `FAILED` and `ERROR` lines (pytest), `✖` lines, `not ok` lines and the `# fail <n>` line (`node --test`).
   2a. A fix in this step changes the tree: after it, run the full commands of item 1 again. A failed full run stays in the evidence: write its counts. A failed suite gets one retry alone (its file with "Test (one file)", or with the file filter of "Test (end to end)") in three cases only: (1) every failing test in it shows a connection sign (`ECONNREFUSED`, `ECONNRESET`, `socket hang up`, a timeout while it connects to a service), and none shows an assertion failure (`expect(`, `Expected`, `Received`, `AssertionError`); (2) the suite crashed with a signal (`SIGSEGV`, `SIGKILL`) before it reported any test; (3) in the same full run, the suite failed after a suite of case 1, with the same connection sign and no assertion failure. Start the retry in the background (Bash `run_in_background: true`, `timeout: 7200000`) and wait for it with `node .claude/scripts/check-slot.mjs wait <its output file>`: the row can wait in the test line first. Any other failure gets no retry. The gate passes only when each failed suite qualified and its retry passed; write `full run: <counts>; infra: <suite> (<sign>), retried alone: <counts>`. Any other failure (except a file that `codex-step.mjs sort` called `- flaky:` or `- base failure:`, Step 2), a failed retry, or a retry that cannot start keeps the gate failed: fix it (or report it as open), then run the full command again. Take the counts from the saved output (search it with the Grep tool). Never run a suite again only to read its counts.
3. Read the result counts per command: passed, failed, skipped. With shards (`[check-slot] shard <i>/<n>` lines), add the counts of each shard; the last line names the failed shards. Check for 0 failed (or only infra failures that item 2a cleared, or only files that `codex-step.mjs sort` called `- flaky:` or `- base failure:`; keep the raw counts in the line), and that the count of tests that ran is not 0 (this applies to a command that ran; a Scoped gate with 0 test files runs no command).
4. Only then report. A skipped test is not a pass. Results from an earlier run do not count, except the Codex scoped run of **After a Codex fallback**, for the files it passed.
@@IF MOD_STEP_GATE@@
5. When all tests pass, run `bash .claude/scripts/workflow-complete-step.sh <plan-basename> test` (`<plan-basename>` without `.md`).
@@END@@

### Red flags — stop if you catch yourself doing one of these

- "The tests should pass" or "probably pass" without a run.
- A result from an earlier run instead of a fresh one (except the Codex scoped run of **After a Codex fallback**, for the files it passed).
- A lint or test verdict from the last lines of a long output.
- "All tests pass" when some were skipped, or when a scoped run ran 0 tests or every file (a Scoped gate with 0 test files runs no command, and says so).
- Only the unit tests ran, but the scope also needs the end-to-end tests.
- An existing test was changed to make it pass, and the plan does not change that behavior.
- A test that would still pass if the feature were not built.
- A partial run reported as the full run (a retry under item 2a is not a partial run; it adds to the full run).

## Step 4 — Summary

- **Loop rounds:** how many fix rounds per loop (unit, end to end, lint; 0 = passed the first time).
- **Tests:** per command: passed, failed, skipped. Unit and end-to-end tests on separate lines.
- **Suite marks:** the `suite mark: …` lines of Step 3, one per full command (only with `--report`).
- **Lint:** the exit code, errors and warnings per command, or "not available yet".
- **Tests written:** one line each, with what it proves.
- **Fixes made:** file and what changed.
- **Failures by layer:** each failure with its layer (test, test data, frontend, backend, environment) and the action taken, or "None".
@@IF HAS_BROWSER_TEST@@
@@IF HAS_TICKETS@@
- **Browser test:** rounds, the report page link, findings fixed, findings listed (sibling, other repo, outside the plan), test data made (accounts, tenants, records), the before/after pairs taken for each ticket ("<k> of <n> tickets have a pair"), the `incomplete: <k> items not tested` line with its items, and the findings marked `fixed, not retested`, and the replay line of the last round that packed (`replay: <path>` or `replay: none (<reason>)`), with the line `items: <absolute path of items.json>` (a later session passes it to `replay.mjs run --items`). `None — <reason>` only when the plan's section says `None`; otherwise a browser test that did not run is `BLOCKED — browser test (<reason>)`, never "skipped".
@@END@@
@@IFNOT HAS_TICKETS@@
- **Browser test:** rounds, the report page link, findings fixed, findings listed (sibling, other repo, outside the plan), test data made (accounts, tenants, records), the `incomplete: <k> items not tested` line with its items, and the findings marked `fixed, not retested`, and the replay line of the last round that packed (`replay: <path>` or `replay: none (<reason>)`), with the line `items: <absolute path of items.json>` (a later session passes it to `replay.mjs run --items`). `None — <reason>` only when the plan's section says `None`; otherwise a browser test that did not run is `BLOCKED — browser test (<reason>)`, never "skipped".
@@END@@
@@END@@
- **AI output:** the table of Step 2b.1 (field, old value, limit, run 1, run 2, run 3), the `owner gate: AI output — <reason>` line of Step 2b.1 item 6, or "None" when the plan has no AI output lines.
- **Open questions:** "none", or each one in ASD-STE100 (the facts, one example step by step, Option A (recommended) and Option B, why A).

Next: `/skill-4-verify`.
