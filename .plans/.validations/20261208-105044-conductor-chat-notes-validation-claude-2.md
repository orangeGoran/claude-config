**Validation round:** 2

## Plan validation: 20261208-105044-conductor-chat-notes.md

**Verdict:** APPROVE WITH CHANGES

The round 1 fixes are correct. Every symbol, signature and line the plan names exists, and the code would compile. One blocking gap is left: the Browser test cannot run in a headless run as written. It has no allow rule for its setup and stop commands, and its test data gives the plan chat no session to continue.

Round 1 fixes checked against the code:
- D10 / step 1: real reports have `### Question <n>:` inside `## Questions` (`.plans/auto-runs/20261129-085803-pipeline-finish-step.md:166,170,187,204`) and an empty `## Questions` with an h2 `## Question 1:` (`.plans/auto-runs/20261207-123013-run-slot-wait-and-hold.md:224,226`). `## Question 1: …` does not start with `Questions`, so the h2 case gives the heading only. Correct.
- planPost: `planPost()` (`server.mjs:7103-7106`) answers 400 `bad request` for a missing or unknown project (`proj` from `projByName(b.project)`, `server.mjs:7679`) and for a slug that fails `safeName()` (`server.mjs:7091`). `../x` fails it, and `.p1` passes it and gets 404 from step 6 (3). The refusal codes match the tests.
- addEvents `out`: `addEvents(proj, list)` (`server.mjs:3087-3111`) appends the queue in its own try/catch (`:3099-3102`) before `appendFileSync(f, lines)` (`:3104`). So `out.queued` set after `:3101` is 0 when the queue append fails, and 1 when only the event log write throws. The D7 logic is sound. Consumers: `server.mjs` (7 calls), `routes/fleet.mjs:154-189`, `routes/sprints.mjs:274-439`. None reads a return value. Correct.
- D8: `outcomeEvents()` (`watch.mjs:85-94`) gives an event for a change of only the status, with `previous` = the old outcome, so `outcome !== previous` is the right filter. Step 5 places the brief after `server.mjs:3888`. The events are written later at `:4039`. Correct.
- D11: `planSessions()` (`server.mjs:4996-5014`) returns `addDirs` only for an upgrade chat (see the non-blocking item about this check).
- Tests: `mpRepo(name, slugs).wt(slug)` exists (`conductor.test.mjs:2588-2605`) and writes the session `run-1.jsonl`, so `chatStart()` (`server.mjs:5567-5568`) gets a session. `- **Outcome**: needs-you` is needed: `outcomeOf('NEEDS DECISION …')` gives `running` (`server.mjs:467-469`), and `parseReport()` reads the Outcome line (`:475`). The events.jsonl-as-folder test mirrors `e2e: a queue that cannot be written …` (`conductor.test.mjs:1461-1475`).

### Blocking issues
- [Template gaps (screens) / allow rules] The Browser test needs commands that have no allow rule in a headless run, and its data gives the plan chat no session. — Plan lines 177-178. `.claude/settings.json:4-50` has no `Bash(ln*)`, `Bash(kill*)`, `Bash(git worktree*)` or `Bash(claude*)` rule. `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:68`) and the fixed rules of `write_run_settings()` (`auto-pipeline.sh:313-321`) do not have them either. The server start command matches `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`. But "with the keychain link" (`ln -s …/Library/Keychains`) and "Stop the server by its PID" (`kill <pid>`) have no rule. A real plan chat also starts only with a session to continue (`server.mjs:5567-5568`: `This plan has no Claude session to continue yet.`). The data "one plan `p1` (no real repo data)" makes no run worktree and no real Claude session, and the `run-1.jsonl` trick of the e2e test does not work with the real `claude --resume`. — Why it breaks: `/skill-3-test` Step 2.5 requires the browser test. A refused command or a plan chat that does not start gives `BLOCKED — browser test`, so the run stops. You cannot read the owner's user settings: a rule there is not verified. — Fix: name how the data is made with allowed commands. For example, one setup flow run through the browser-usability-test `run.mjs` (allowed through `RUN_EXTRA_ALLOW`) that makes the throwaway HOME in `QA_DIR`, the keychain symlink, the repo with `.plans/p1.md`, the run worktree and one real Claude session in it. Stop the server with the skill's `cleanup.mjs` (or another allowed command). Or move the real-claude check to an owner step under After merge, and say why.

### Non-blocking concerns
- [Wiring / D11] `planChatArgs(proj, slug)` calls `planSessions(proj, slug)` a second time. Evidence: `chatStart()` already has `ps` (`server.mjs:5562`), and `planSessions()` reads the transcript folder and runs `mkdirSync` for an upgrade chat (`:5001`). `addDirs` is also not a reliable upgrade sign: it is `[]` when the upgrade worktree is gone (`:5004`), and `undefined` for every other chat (`:5013`). The plan-file check already excludes upgrade chats, because their slug is `bootstrap-upgrade-<hash>` (`UPGRADE_CHAT`, `:1350`) and has no plan file. — Suggestion: pass `ps` from `chatStart()` (`planChatArgs(proj, slug, ps)`), or test `upgradeSession(proj, slug)` / `UPGRADE_CHAT`. Treat a missing `addDirs` as empty.
- [Contradiction] Security says "the browser test checks that a second dash command still asks" for a compound `… tell … && …` (plan line 70). The Browser test checks only a separate `dash … push acme-api p1` (line 178). — Suggestion: make the two the same, for example by adding the compound case to the Browser test.
- [Security, not verified] How Claude Code treats `$(…)` or a backtick inside the quoted text under a matching prefix rule (`… tell acme-api p1 "$(…)"`) is not verified here. The plan relies on the hint only (line 71). — Suggestion: add one browser-test step that checks that `tell … "$(date)"` still asks for permission, or state the assumption.
- [Tests] The test `a queued note whose event log write fails …` asserts "the server log has one line about the event log". That count can break when a watcher tick of the same project calls `addEvents()` with events while `events.jsonl` is a folder (`server.mjs:4039`). — Suggestion: match the exact log text of `conductorTell()`, wait with `until()`, and remove the folder in a `finally`, as the queue test does (`conductor.test.mjs:1465-1474`).
- [Step 4 detail] `addEvents()` returns at once for an empty list (`server.mjs:3088`). — Suggestion: set `out.queued = 0` before that return.
- [Tests] The title of the plan-chat flags test names "a lead chat … do not", but its body checks only the conductor and a project with no group (plan line 159). — Suggestion: add the lead chat assertion (`l.starts()` has no `tell` rule and no `--append-system-prompt`), or change the title.
- [Docs] The intro paragraph of "The conductor" lists the events that the conductor gets: "(merged PRs, run outcomes, plans that started, lead chat replies)" (`docs/plans-dashboard.md:664`). Step 10 adds a bullet but does not update this list. — Suggestion: add "plan chat notes" there, as step 3 does for `introText()`.
- [Contracts] The run-report headings that `reportBrief()` reads (`## Open items`, `### Question <n>:`) become a contract between the template and the dashboard. This is like the Insights lines of `apps/dashboard/AGENTS.md` ("Run-report lines that Insights reads are a contract"). — Suggestion: name `reportBrief()` in that rule, or in a code comment next to the template bullet.

### Edge cases the plan should address
- A conductor that is on but paused (the context limit, or a send that failed): the note is queued and gets 200. The chat AI thinks that the conductor read it, but delivery waits. Say that 200 means "queued", not "read".
- A text that is only spaces or only line ends: after the trim it is empty, so 400 `bad text`. Add it to the refusal test next to "empty text".
- A body `text` that is not a string (a number, an array): step 6 (4) says "a string". Add it to the refusals.
- A plan slug that is in `.plans/` and also in `.plans/done/`: both checks pass. No problem, but the event names only the slug.
- A run report that is deleted or unreadable between the outcome read and the brief read: step 5 gives no brief. A unit test or the watcher test can show that the event still comes, with no `open` and no `questions`.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [ ] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (the How to verify block passes: `node --test*`, `grep *`, `changelog-validate.mjs*`, `check-slot.mjs *` are in `.claude/settings.json`. The Browser test setup and stop commands have no rule; see the blocking item)

```
Update the plan at .plans/20261208-105044-conductor-chat-notes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make the Browser test runnable in a headless run. Name how the test data is made with allowed commands only: for example one setup flow through the browser-usability-test run.mjs that makes the throwaway HOME in QA_DIR, the keychain symlink, a repo with .plans/p1.md, the run worktree and one real Claude session in it (a plan chat starts only with a session to continue). Stop the server with an allowed command (for example the skill's cleanup.mjs), not a bare kill. Or move the real-claude check to an owner step under After merge, and say why. (evidence: plan lines 177-178; server.mjs:5567-5568; .claude/settings.json:4-50 and auto-pipeline.sh:68,313-321 have no ln, kill, git worktree or claude rule)

SHOULD FIX:
1. In step 7, pass the `ps` of chatStart() to planChatArgs (or test upgradeSession(proj, slug) / UPGRADE_CHAT) and do not call planSessions() again. Treat a missing addDirs as empty; the plan-file check already excludes upgrade slugs. (evidence: server.mjs:5562, 5001, 5004, 5013, 1350)
2. Make Security and the Browser test say the same thing about the compound command (`… tell … && …` still asks), or add that case to the Browser test. (evidence: plan lines 70 and 178)
3. Add a Browser test step that checks that `tell … "$(date)"` still asks for permission, or state the assumption about command substitution. (evidence: plan line 71)
4. In the events.jsonl-as-folder e2e test, assert the exact log text of conductorTell() with until(), and remove the folder in a finally. (evidence: conductor.test.mjs:1461-1475; server.mjs:4039)
5. In step 4, set out.queued = 0 before the early return of an empty list. (evidence: server.mjs:3088)
6. Add the lead chat assertion to the plan-chat flags test, or change its title. (evidence: plan line 159)
7. In step 10, also add "plan chat notes" to the event list of the intro paragraph of "The conductor". (evidence: docs/plans-dashboard.md:664)
8. Name reportBrief() as a reader of the run-report headings (a code comment, or the contract rule in apps/dashboard/AGENTS.md). (evidence: apps/dashboard/AGENTS.md, "Run-report lines that Insights reads are a contract")

ADD THESE EDGE CASES:
- A conductor that is on but paused: 200 means "queued", not "read".
- A text that is only spaces or line ends: 400 bad text (add it to the refusal test).
- A body text that is not a string: 400 bad text.
- A run report that cannot be read at brief time: the run-outcome event still comes, with no open and no questions.

Do not change anything the validation did not flag.
```

Commands that touched a service or the database: none.

/Users/gorantubic/Workspace/claude-config/.plans/.validations/20261208-105044-conductor-chat-notes-validation-claude-2.md
