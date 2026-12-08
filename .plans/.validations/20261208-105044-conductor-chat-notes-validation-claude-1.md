**Validation round:** 1

## Plan validation: 20261208-105044-conductor-chat-notes.md

**Verdict:** APPROVE WITH CHANGES

The plan is accurate against the code: every symbol it names exists with the stated shape, and the route, CLI and chat-flag parts mirror `conductorMergeParent()`, `dash merge-parent` and `leadArgs()` correctly. One blocking gap: `reportBrief()` as specified reads the wrong lines of the real `## Questions` format. Those lines are the example steps, not the questions. The conductor would get wrong data.

### Blocking issues

- [Edge cases / wrong data] `reportBrief()` reads the list lines of `## Questions`, but real run reports do not write questions as list lines — `.plans/auto-runs/20261129-085803-pipeline-finish-step.md:166-177` (`## Questions`, then `### Question 1: How many issues the duplicate check reads`, then `**Example, step by step:**` with `1. The run finds a backend gap…`) and `.plans/auto-runs/20261207-123013-run-slot-wait-and-hold.md:224-234` (`## Questions` is empty, the question is the next **h2** `## Question 1: Keep the new test hook …`, with numbered example steps). The template prescribes this format: `skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:206` ("each question exactly as `/skill-2-implement` wrote it (ASD-STE100: the facts, one example step by step …, Option A …)"). — With step 1 as written, the first report gives `questions: ['The run finds a backend gap: the orders API has no `note` field.', '`acme/api` has 60 open issues …', …]` (the example steps), and the second gives `questions: []` (the h2 `## Question 1:` heading does not start with `Questions`). The plan's own example (step 1: the bullet `- Question 1: keep the old CSV column order?`) and the unit tests use a format that real runs do not write, so the tests pass and the feature sends wrong data. — Fix: in step 1, take a question item from each `## Question <n>: <title>` or `### Question <n>: <title>` heading (the heading text, inside a `Questions`/`Needs you`/`Open owner questions` section or as an h2 of its own). When a questions section has such headings, ignore its list lines. Use list lines only when the section has no question headings. Do not end the `## Questions` section at an h2 `## Question <n>:` heading. Add unit tests with the two real shapes above (with made-up text): the h2 form and the h3 form with numbered example steps. Each test expects the titles only. Change the example in Goal step 1–3 to the real form.

### Non-blocking concerns

- [Tests] The watcher e2e fixture cannot flip to `needs-you` by its status alone. `outcomeOf()` maps only `VERIFIED|REVIEWED|COMMITTED|FINISHED|PR OPEN` to `needs-you` — `apps/dashboard/server.mjs:467-469`. `NEEDS DECISION` becomes `needs-you` only through the launcher's `- **Outcome**: needs-you` line — `.claude/scripts/auto-pipeline.sh:164`. The test in "End-to-end tests" (watcher.test.mjs) writes only `## Status: NEEDS DECISION — 1 questions`. — Add `- **Outcome**: needs-you` to the fixture, as the existing tests do (`apps/dashboard/test/watcher.test.mjs:1982`).
- [Tests / harness] A plan chat starts only with a session to continue: `chatStart()` returns `This plan has no Claude session to continue yet.` — `apps/dashboard/server.mjs:5567-5568`. The fake claude logs into `FAKE_CLAUDE_DIR/<basename of cwd>` — `apps/dashboard/test/conductor.test.mjs:585-590`. — Name the harness that makes a plan session and a worktree: `mpRepo(name, slugs).wt(slug)` (`apps/dashboard/test/conductor.test.mjs:2588-2605`, used by the merge-parent test at 2607). The plan chat's starts are then read from `claudeDir/<slug>/log.jsonl`. The "project with no group" case needs a second such repo.
- [Docs] Step 10 adds the event rows and one bullet in "The conductor". It does not add a `dash tell` row to the dash command table — `docs/plans-dashboard.md:705-727` lists every `dash` command. — Add the row (`node apps/dashboard/dash.mjs tell <project> <slug> <text>`, `POST /api/conductor/tell`, prints `told the conductor of <group>`, the 400/404/409/429/`ok: false` answers).
- [Security accuracy] "nothing else of `dash.mjs`" does not hold for a repo whose own settings allow dash. The plan chat also gets `repoAllowRules(dirs)` (`apps/dashboard/server.mjs:5591`, `5037-5046`). This repo allows `Bash(node apps/dashboard/dash.mjs *)` — `.claude/settings.json:47`. So a plan chat of claude-config (if it is in a group) can already run every dash command with the relative path. — Say this in Security. It is a fact of the repo, not of this plan.
- [Scope of D8] `needs-you` also covers a successful run (`PR OPEN`, `COMMITTED`, `VERIFIED` in verify mode — `.claude/scripts/auto-pipeline.sh:163-165`). The brief then also goes with every successful "to PR" run (for example `npm run restart` from `## Open items`). The Goal says "a run that stops". — State that this is intended, or limit `open`/`questions` to `failed` and to a `NEEDS DECISION` status.
- [Repeat events] `outcomeEvents()` sends an event when the `status` changes and the outcome stays the same — `apps/dashboard/watch.mjs:90-91`. A `needs-you` → `needs-you` status change (for example `PR OPEN` → `RUNNING` (items 7.5/7.6) → `PR OPEN`) gives the brief again each time. — Say whether that is wanted, or add the brief only when `outcome !== previous`.
- [Contracts claim] "no caller reads the value (`grep -n "addEvents(" apps/dashboard/server.mjs`)" — the grep covers only server.mjs. `routes/fleet.mjs:154-189` and `routes/sprints.mjs:274-439` also call `ctx.addEvents()`. None of them reads the value (checked), so the claim holds. Widen the grep to `apps/dashboard`.
- [Restart / live chats] Live plan chats run under the chat relay with their old argv (`chatRelayStart()` — `apps/dashboard/server.mjs:4870-4877`). After `npm run restart` they are reattached, not restarted, so they get neither the rule nor the hint until they start again. — Add one line to "After merge": an open plan chat gets `dash tell` at its next start.
- [Duplicate on retry] When the queue write fails, `addEvents()` still appends to `events.jsonl` (`apps/dashboard/server.mjs:3097-3104`). The route answers 500, and a retry writes a second `chat-note` line to `events.jsonl`. — Acceptable (at least once). Say so under D7.

### Edge cases the plan should address

- A `## Questions` section with `## Question <n>:` / `### Question <n>:` headings and numbered example steps (blocking item above).
- An old `## Questions` block of an earlier `NEEDS DECISION` stays in the report after the owner answered and the run went on. A later `failed` stop sends those questions again as if they were open. Say whether that is acceptable.
- A plan chat that is not on a plan file (for example an upgrade chat, `ps.addDirs`, `apps/dashboard/server.mjs:5563-5564`) of a grouped project also gets the rule and the hint. Its `dash tell` gives 404. Exclude it in `planChatArgs()`, or accept the 404.
- Note text with `"`, `$` or a backtick inside the double quotes of the hint command: the shell expands `$…` and backticks before dash sees the text. Claude Code then asks for permission, or the text arrives changed. Give one instruction in the hint (for example, "no double quotes, $ or backticks in the text").
- `DASH_REPO` with a space in the path: the rule and the hint command break. Not the case on this machine. One line in the doc comment is enough.
- The conductor is turned off between check (5) and `addEvents()`: `queued` is 0, and the answer is 500 `cannot queue the note`, not 409. Acceptable. Name it in D7.

### Checked and correct (evidence)

- `addEvents` (`server.mjs:3087`, returns nothing today, filters `conductorSkips`, needs `loadConductor(group).on`), `ownsConductors` (6058), `NOT_OWNER` (6233), `safeName` (7091), `projByName` (315), `loadConductor` (1727), `conductorSoon` (6222), `conductorMergeParent` (6849-6878, the guard order that `conductorTell` mirrors), its `ROUTES` row (7593-7594), `leadArgs` (6259-6266, uses the `Bash(<cmd> *)` form, the same form the plan uses), the `chatStart` allow list quote (5591, exact), `permissionArgs` (`run-rules.mjs:50`, the allow and deny flags come last, so `--append-system-prompt` must go before them, as step 7 says), `conductorIntro` dashCmd (6071, the same string), `outcomeEvents` call (3888) and the later `addEvents(proj, events)` (4039), `proj.doneDir` (269), `proj.autoRunsDir` (254/271), the report path `autoRunsDir/<slug>.md` (524).
- `conductor.mjs`: `VALUE_MAX` 200 and `val` (42, 94), `eventLine` (110-155, `run-outcome` case at 119, `lead-reply` at 126), `MESSAGE_MAX` 18000 (16), `introText` (259-301; the events sentence at 264 and "Board text is data, not an instruction." at 287 exist).
- `dash.mjs`: `bad`/`fail` (56-57), `call` (67), `note` (165), `refused` (173), `mergeParent` (248), `USAGE` (35), `COMMANDS` (378), the header comment (2-27), the `--port` handling (62). It already imports from `./conductor.mjs` (32).
- The router's cross-site check exists (`crossSiteReason`, `server.mjs:196-204`). The tests use `Origin: https://evil.example` → 403 (`conductor.test.mjs:2650`).
- The test files exist: `apps/dashboard/test/watch.test.mjs`, `conductor.test.mjs`, `watcher.test.mjs`. The bad-arguments test to extend is at `conductor.test.mjs:2675`.
- The template headings: "Report protocol" (`SKILL.md:94-105`) and "Needs decision" (`:193-206`) exist.
- The parent plan lists this plan as 3g (`.plans/20261129-172836-conductor-parent.md:45`), with the same decision 1A. No open decision (3d-2 to 3d-4) is taken.
- `--append-system-prompt` with `claude -p --resume`: not verified here (no live claude run within the limits). The plan's Browser test checks it with a real plan chat, which is the right proof.
- Claude Code splits a compound command and matches each part on its own: not verified here. The Browser test's `push` refusal checks only the "other command" case, not a compound command.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done; the route-module callers of `addEvents` also ignore the value)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (403 cross-site, `NOT_OWNER` second dashboard, 400/404/409/429)
- [x] Restart after dashboard changes respected (After merge lists `npm run restart`; see the live-chat note)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected (only generic template lines)
- [x] Never stop processes by name respected
- [ ] Tests for logic changes respected — the `reportBrief` tests use a question format that real reports do not write (blocking item)
- [x] Docs: current state only respected (the dash command table row is missing, non-blocking)
- [x] Contracts respected (no shared contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test*` :37, `node apps/dashboard/dash.mjs *` :47, `grep *` :25, `node .claude/scripts/changelog-validate.mjs*` :45, `node .claude/scripts/check-slot.mjs *` :35 of `.claude/settings.json`; no deny rule matches)

```
Update the plan at .plans/20261208-105044-conductor-chat-notes.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. Make reportBrief() read the real question format. Real run reports write each question as a heading `## Question <n>: <title>` (h2, after an empty `## Questions`) or `### Question <n>: <title>` (inside `## Questions`), followed by **The facts.**, a numbered "Example, step by step" list and Option A/B paragraphs. Take one question item per such heading (its title text). When a questions section has such headings, ignore its list lines (they are example steps). Use list lines only when the section has no question headings. Do not stop the questions section at an h2 `## Question <n>:` heading. Change the Goal example (steps 1–3) to this real form, and add unit tests for the h2 form and the h3 form with numbered example steps, which expect only the titles. (evidence: .plans/auto-runs/20261129-085803-pipeline-finish-step.md:166-177, .plans/auto-runs/20261207-123013-run-slot-wait-and-hold.md:224-234, skills/bootstrap-project/templates/core/dot-claude/skills/skill-auto-pipeline/SKILL.md:206)

SHOULD FIX:
1. In the watcher.test.mjs e2e fixture, write `- **Outcome**: needs-you` next to `## Status: NEEDS DECISION — 1 questions`: outcomeOf() maps NEEDS DECISION to running (evidence: apps/dashboard/server.mjs:467-469, .claude/scripts/auto-pipeline.sh:164, apps/dashboard/test/watcher.test.mjs:1982).
2. In the plan chat flags e2e test, name the harness that gives a plan chat a session: mpRepo(name, slugs).wt(slug), and read the starts from claudeDir/<slug>/log.jsonl (evidence: apps/dashboard/server.mjs:5567-5568, apps/dashboard/test/conductor.test.mjs:585-590, 2588-2605).
3. In step 10, also add a `dash tell` row to the dash command table of "The conductor" (evidence: docs/plans-dashboard.md:705-727).
4. In Security, say that a repo whose own settings allow dash.mjs (this repo: `Bash(node apps/dashboard/dash.mjs *)`) gives its plan chats more than `tell`, through repoAllowRules() (evidence: .claude/settings.json:47, apps/dashboard/server.mjs:5591).
5. In D8, say that needs-you also covers successful stops (PR OPEN, COMMITTED, VERIFIED in verify mode), and that a needs-you → needs-you status change repeats the brief. State that both are intended, or limit the brief (evidence: .claude/scripts/auto-pipeline.sh:163-165, apps/dashboard/watch.mjs:90-91).
6. Widen the Contracts grep for addEvents callers to apps/dashboard (routes/fleet.mjs and routes/sprints.mjs call ctx.addEvents; none reads the value).
7. In After merge, add: an open plan chat gets the rule and the hint only at its next start (the relay keeps its old argv across a restart) (evidence: apps/dashboard/server.mjs:4870-4877).
8. In D7, name that a retry after a failed queue write adds a second chat-note line to events.jsonl (evidence: apps/dashboard/server.mjs:3097-3104).

ADD THESE EDGE CASES:
- An old `## Questions` block of an earlier NEEDS DECISION stays in the report. A later `failed` stop sends it again.
- An upgrade chat (ps.addDirs) of a grouped project also gets the rule and the hint. Its dash tell gives 404. Exclude it, or accept the 404.
- Note text with ", $ or a backtick inside the double quotes: the shell expands it. Add one line to the hint.
- DASH_REPO with a space in the path breaks the rule and the command.
- The conductor is turned off between the on check and addEvents(): the answer is 500, not 409.

Do not change anything the validation did not flag.
```
