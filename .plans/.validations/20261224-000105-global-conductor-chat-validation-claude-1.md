**Validation round:** 1

## Plan validation: 20261224-000105-global-conductor-chat.md

**Verdict:** APPROVE WITH CHANGES

### Blocking issues
- None.

### Non-blocking concerns
- [Regression] Step 7 moves the intro code into `withIntro(proj, slug, ch, q, intro)` "that gives the new text" only. That code also replaces the local chat state `a` and saves it — `apps/dashboard/features/chat/chat-actions.mjs:51,62,66`; line 69 then saves `{ ...a, paused: false, … }` — with a text-only helper, `a` at line 69 is the state from before the intro, so for a paused or usage-limited conductor the save removes the new `introHash` / `introOwed`, and the conductor gets its rules again. The step says "The conductor must behave as before", and the plan names no test for this combination — make the helper give `{ q, a }`, or load `a` again after the call; add a test (a paused conductor, a new session, one owner message: the `introHash` stays and the second message has no intro).
- [Safety] The guard hook can fail open. The start of the hook mirrors `leadArgs()`: `<process.execPath> <guard.mjs> <prefix>` — `apps/dashboard/features/conductor/routes.mjs:251-253`. When the hook cannot start (for example, a Node upgrade removed the binary that the running server uses, or an import fails), it ends with a code that is not 2. Claude Code treats such a hook error as non-blocking (from the Claude Code hook rules, not verified in this repo). Then the allow rules of the user settings and the mode Auto decide, and R1 is not true — end the hook command with `|| exit 2`, and add a case to the "hook command as a shell command" test: a command with a guard path that does not exist ends with 2.
- [Test data] The browser test needs the real path of its temp folder. The server makes the transcript folder name from the cwd text as given — `apps/dashboard/routes/project-runs.mjs:118-119`. macOS temp paths can be symlinks (`/var/…` → `/private/var/…`), and `claude` can write below the real path name. Then the chat shows no history, and the checks "the messages stay" and "restart" fail for a wrong reason (not run here) — tell the script to use `realpathSync()` on the temp folder before it makes `<tmp>/claude`.
- [Collision] Step 14 gives `chatMetaKey()` the value `all`. A plan chat uses the plain project name as its key — `apps/dashboard/features/chat/panel.js:46` — so a project with the name `all` shares its commands and models with this chat — use `all:groups`, as `lead:` and `group:` do.
- [Tests] The refusal list of `global-chat.test.mjs` misses the nearest wrong commands. `-` is a legal character of R2, and `dash` has `sprint-done`, `sprint-add`, `sprint-note` and `sprint-merge`, which write — `apps/dashboard/bin/dash.mjs:626` — a prefix check in place of a whole-word check would pass every test in the plan — add `sprint-done` and `sprint-merge` to the refusals.
- [Tests] "A run that breaks one line means that the intro text changes and all three runs start again" has no limit — plan section "AI output" — a headless run can loop on real `claude` calls — set a maximum (for example 3 rounds), then list the lines that still fail under Open items.
- [Edge] At 600 px or less the row is hidden only with CSS, but `chatsModel()` still has it: the head count of **Conductors** and the 💬 count include it (`apps/dashboard/features/chat/chats-side.js:126-133,314`), and Control+Shift+A can pick it and do nothing (`apps/dashboard/page/js/shell/keys.js:25-32`) — accept it and say so, or leave the row out of the model on a narrow screen.

### Edge cases the plan should address
- A PR that is not in the merge list (a running or merged PR) — `dash groups` lists only the PRs that wait for the owner, and `dash epics` prints `PR #<n>` with no URL (`apps/dashboard/features/epics/epics-text.mjs:7-10,33`). R4 says to link each PR, so the chat can guess a wrong repo. The intro must say: with no URL and no clear repo, name the PR with no link.
- The owner clicks ✕ on a lead tab, or opens a checklist tab or a sprint, while All groups is open — `pickLead(null)` and `showChecklist()` → `pickGroup()` (`apps/dashboard/features/checklist/panel.js:15,45-51`) leave All groups with step 17. Add these two rows to the "how each control leaves All groups" table, so the browser test checks the choice.
- A group or a project is added while the session runs — the intro text has the groups, so its hash changes and the next message gets the rules again through `INTRO_CHANGED`. This is correct; add one test line for it.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (the symbols of the two earlier plans were checked against those plans)
- [x] Reference implementation mirrored, deviations justified
- [ ] Breaking changes for changed symbols listed (consumer search done) — the consumers are covered, but the conductor's intro state is at risk (first concern)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; no accounts, 403 cross-site and the not-owner answer are covered)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`check-slot.mjs *` and `changelog-validate.mjs*` in `.claude/settings.json`; the browser script in `RUN_EXTRA_ALLOW`, `.claude/scripts/auto-pipeline.sh:83`; no deny rule matches)
- [x] Release note step present

Not verified (needs a live run): that Claude Code runs the hook with the matcher `*` for every tool, that `--tools Bash` removes every other tool, and that a real `claude` starts inside a headless pipeline run. The "AI output" section of the plan checks the first and the third.

```
Update the plan at .plans/20261224-000105-global-conductor-chat.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. Step 7: make withIntro() give the new text and the new chat state ({ q, a }), or load the chat state again after the call, so the later save of paused/fails/limitUntil does not remove introHash and introOwed. Add a test with a paused conductor and a new session. (evidence: apps/dashboard/features/chat/chat-actions.mjs:51,62,66,69)
2. Step 4: end the hook command in --settings with "|| exit 2", so a hook that cannot start refuses the tool. Add a test with a guard path that does not exist. (evidence: apps/dashboard/features/conductor/routes.mjs:251-253)
3. Browser test: use realpathSync() on the temp folder before the script makes <tmp>/claude. (evidence: apps/dashboard/routes/project-runs.mjs:118-119)
4. Step 14: chatMetaKey() gives "all:groups", not "all". (evidence: apps/dashboard/features/chat/panel.js:46)
5. Tests, global-chat.test.mjs: add sprint-done and sprint-merge to the refused commands. (evidence: apps/dashboard/bin/dash.mjs:626)
6. AI output: set a maximum number of rounds, then report the lines that still fail under Open items. (evidence: the plan, section "AI output")
7. Step 18: say what the counts and Control+Shift+A do with the row at 600 px or less, or leave the row out of the model there. (evidence: apps/dashboard/features/chat/chats-side.js:126-133,314; apps/dashboard/page/js/shell/keys.js:25-32)

ADD THESE EDGE CASES:
- A PR with no URL in the facts: the chat names it with no link and does not guess the repo.
- ✕ on a lead tab, and opening a checklist tab or a sprint, while All groups is open.
- A group or project added while the session runs: the next message gets the new rules once.

Do not change anything the validation did not flag.
```
