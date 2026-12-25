**Validation round:** 2

## Plan validation: 20261224-074316-global-chat-link-cards.md

**Verdict:** APPROVE WITH CHANGES

Code paths below are in the worktree of PR #497 (`auto/20261224-000105-global-conductor-chat`, commit c145581e), below `apps/dashboard/`. All 7 blocking findings of round 1 are fixed in the plan, and the edits caused no regression.

### Blocking issues

None.

### Non-blocking concerns

- [Tests] The `chatItemHtml()` cases of step 22 need `initChatStream()`, which starts two `setInterval` timers with no `unref()` — `features/chat/stream.js:13` and `:18`; `test/chat-object.test.mjs:66-73` replaces `setInterval` during the init because "a live timer keeps the run open" — without the same replacement, `link-card.test.mjs` never ends in the test line. Name it in step 22 or in Harness constraints.
- [Validation error] Step 14 checks the keys only with a regular expression. The POST body is free JSON (`server.mjs:501-506`), and `RegExp.test()` turns `["example/acme-api#61"]` into a good string; `.toLowerCase()` then throws, and the answer is 500 with the raw error (`server.mjs:717`), not the 400 of the contract — check `typeof === 'string'` first, and add one test with a list.
- [Tests] R3 step 3 asks for the same key in `html_url` before it looks for a PR. A PR has the address `/pull/<n>` and normally no `sub_issues_summary` (`epics-read.mjs:51` accepts a null total only for a PR), so the answer is the error "try again", not the state `no` — nothing wrong is written, but the order and the result are not clear. Check `pull_request` first, and say in the test which result a PR gives.
- [Browser test] The browser test turns the watcher on (3a used `DASH_WATCH_MS=0`), but does not name the switches of `apps/dashboard/AGENTS.md:23-24`, nor `DASH_NO_NOTIFY=1` (`features/watcher/watcher-notify.mjs:135`) — the test server can start a branch suite and send real macOS notifications to the owner. Add `DASH_BRANCH_SUITE=0`, `DASH_NO_NOTIFY=1` and a throwaway `CHECK_SLOT_DIR`.
- [Browser test] The plan does not say how the test dashboard starts. A command that starts with `PATH=…` (for the fake `gh`) matches no allow rule: the rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:83`), and no `kill` rule was found there — use the way of 3a: the click script starts and stops the server and runs through `run.mjs`, which has an allow rule.
- [Steps] Steps 14, 16 and 17 are longer than 2 to 5 minutes. A split is optional.

### Edge cases the plan should address

- A refresh of the epics runs longer than 60 s, and the card is drawn again before `relink()` ends — `GET /api/epic-link` still reads the old `epics.json` and says `open`, so a card that said "Added to the epic" shows the button again. A new click is safe (step 4 of R3), but the state is wrong for the owner. Let a card with the state `linked` from a click keep it, or ask again only for the other states.
- The watcher lock goes to another dashboard during the reads of R3 steps 3 to 5 — the `POST` still goes out, but `relink()` saves nothing (`epics-read.mjs:35`). A second `holdsLock()` check directly before step 6 costs nothing.

### What was checked

- `epicsReader()`: `run()` loads the cache at its start and saves it at its end, and `running` is null before the promise settles (`epics-read.mjs:97-112`), so the wait in `relink()` is right. The raised or lowered `total` changes the mark (`epics-read.mjs:83`), so the next refresh reads the parent again.
- `EPICS_NEEDS` has `holdsLock`, `gh`, `ghProblem`, `redact`, `listSubIssues`, `allProjects` and `json` (`features/epics/routes.mjs:13-16`). `gh(proj, args, input)` writes the input to stdin (`routes/gh-lists.mjs:16-25`). The handler gets `url` and `b` (`server.mjs:715`).
- `DASH_TEST_TICK=1` turns the epics timer off (`features/epics/routes.mjs:154`), so the written `epics.json` of the server tests stays. `world()` takes `{ github: true }` (`conductor-helpers.mjs:434`).
- The source check that step 21 changes is `owner-steps.test.mjs:50`. `conductorAskPo()` makes a sub-issue with `gh issue create --parent` (`ask-po.mjs:318`), so the reference is right.
- `FEATURE_PAGES['global-chat']` exists only when the entry has `page` files (`routes/page.mjs:93`); step 19 adds them, and the binding of step 20 has defaults and passes the binding tests of `test/features.test.mjs`.
- `.ck-box`, `.ck-key`, `.chip` and `button.primary` are global rules (`features/checklist/cards.css:7,13`, `features/plans/plan-tree.css:9,171`).
- The list of the five files that both 3b and 3c change is right, and 3c has the same list. No file of this plan is missing in it.
- Not verified: the live behavior of the GitHub sub-issue `POST`, and that the real `claude` writes the block as asked. The plan leaves the first to the owner's first click and measures the second in **AI output**.

### Checklist

- [x] All referenced files, lines, sections and symbols exist as stated
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently
- [x] Tests cover success / validation error / 401-403 / 404 / another scope (tenant or owner, when the project scopes data) per endpoint (no accounts; an unknown ticket gives 200 with `no`)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`check-slot.mjs *` and `changelog-validate.mjs*` in `.claude/settings.json:38,53`; no deny rule matches)
- [x] Release note step present (or `no-changelog` justified)

```
Update the plan at .plans/20261224-074316-global-chat-link-cards.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
None.

SHOULD FIX:
1. In step 22 or Harness constraints, say that link-card.test.mjs replaces setInterval while it calls initChatStream(), as test/chat-object.test.mjs does, or the test run never ends. (evidence: features/chat/stream.js:13 and :18, test/chat-object.test.mjs:66-73)
2. In step 14, check that each key is a string before the regular expression, and add a test: a list as `ticket` gives 400. (evidence: server.mjs:501-506 and :717)
3. In R3 step 3, check `pull_request` before the `html_url` key, and say in the make() test which result a PR gives. (evidence: features/epics/epics-read.mjs:51)
4. In the Browser test, add DASH_BRANCH_SUITE=0, DASH_NO_NOTIFY=1 and a throwaway CHECK_SLOT_DIR, because the watcher is on. (evidence: apps/dashboard/AGENTS.md:23-24, features/watcher/watcher-notify.mjs:135)
5. In the Browser test, say that the click script starts and stops the server and runs with `node ~/.claude/skills/browser-usability-test/scripts/run.mjs <script>`, as in plan 3a. (evidence: .claude/scripts/auto-pipeline.sh:83)

ADD THESE EDGE CASES:
- A refresh runs longer than 60 s after a good click: a card with the state `linked` from a click must not go back to `open`.
- The watcher lock is lost during the reads: check holdsLock() again directly before the POST.

Do not change anything the validation did not flag.
```
