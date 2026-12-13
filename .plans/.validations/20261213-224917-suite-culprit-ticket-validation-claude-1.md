**Validation round:** 1

## Plan validation: 20261213-224917-suite-culprit-ticket.md

**Verdict:** APPROVE WITH CHANGES

Most of what the plan names is real and matches the code. These exist as the plan says: `runJob()`, `suiteIn()`, `installIn()`, `ensureSuiteTree()`, `tell()`, `view()` and `flakyOutOf()` in `branch-suite.mjs`; `TEST_LINE_NEEDS` in `routes.mjs:12-13`; `gh`, `ghProblem`, `addEvents` and `repoOf` in `CTX` (`server.mjs:516`, `server.mjs:519`); `eventLine()` and `val()` in `conductor.mjs:95,132`; `MEMBER_ASSOCIATIONS` and `repoOf()` in `core/groups.mjs:66,72`; `redact()` in `core/watch.mjs:269`; `setup()`, `red()`, `by()`, `main()` and `readOrEmpty()` in `branch-suite.test.mjs:36-114`; `GET /api/events` in `server.mjs:574`. No new `KNOWN_USES` pair is needed: all new imports stay inside `features/test-line/` or go to `core/` (`test/features.test.mjs:227-251`). The "How to verify" commands have allow rules (`.claude/settings.json:25` `Bash(grep *)`, `:38` `Bash(node .claude/scripts/check-slot.mjs *)`), and no deny rule matches them.

The 6 blocking issues below are about the ticket path, a bisect edge case, the conductor and an owner decision. Each one has a small, defined fix, so the verdict is APPROVE WITH CHANGES and not NEEDS REWORK.

### Blocking issues

1. [Discrepancy / tests] The harness project URL makes `repoOf()` return null, so every ticket test takes the "no GitHub repo" path. — The plan at line 148 sets `issuesUrl: 'https://github.com/example/acme-web/issues'`. `core/groups.mjs:7` is `ISSUES_RE = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/issues\/$/`, which needs the trailing `/`. The real value has it: `routes/registry.mjs:29` writes `https://github.com/${m[1]}/issues/`. — Because of this, the branch-suite tests "one `issue create`" and "ticket ref" (plan lines 176, 178) fail. An implementer who "fixes" this in `repoOf()` would change a shared core function. — Fix: use `issuesUrl: 'https://github.com/example/acme-web/issues/'` in the harness (step 11), and in any `culprit.test.mjs` fake project.

2. [Public repo / discrepancy] `redact()` does not remove local paths, and it cuts its input to 500 characters. — `core/watch.mjs:269-276` removes only URL credentials, query strings, Bearer tokens, `<name>=<x>` secrets and token prefixes, then runs `.slice(0, 500)`. The plan says "no local paths … every text goes through `redact()`" (lines 37, 50, 129). Its unit test expects "a home path … in a title are not in the body (redacted)" (line 161). That test cannot pass with `redact()` alone. If the implementer runs `redact()` over the whole body, the 500-character cut drops the marker line, and then `findTicket()` can never find the ticket. — Fix: name the path scrub in step 1, for example a `noPaths(text)` in `culprit-core.mjs` that changes `os.homedir()` and `/Users/<name>/` / `/home/<name>/` prefixes to `~`. Apply `noPaths(redact(value))` to each value. Never apply `redact()` to the assembled body. Add a test with a body longer than 500 characters that still ends with the exact marker line.

3. [Steps / restart recovery] After a restart, the ticket recovery path can never run, so the ticket and the event can be lost for good. — `suiteTicket()` runs only when `change === 'red'` (plan step 6, line 143). `noteChange()` returns `'red'` only once per turn (`branch-suite-core.mjs:99-103`). The final write saves `noted: 'red'` before the ticket starts (`branch-suite.mjs:426-436`). So if the dashboard restarts after the `{ tip, at }` record (step 4, line 141) and before the URL is saved, or before `addEvents()`, every later run is red→red with `change` null. `suiteTicket()` is never called again, so `findTicket()` (step 4, line 140) is dead code. The event is never sent, and the entry keeps `{ tip, at }`. Step 9 (line 146) draws only `url` or `error`, so the drawer shows nothing. `recover()` (`branch-suite.mjs:470-486`) looks only at `running`. — Fix: add a catch-up step. On the next `suiteTick()` (or at the start of the next `runJob()`), take each entry with `noted: 'red'` whose `ticket` is missing or is `{ tip, at }` with no `url` or `error` for the red turn. Run `suiteTicket()` for it (that runs the `findTicket()` path), and send the `suite-red` event once, guarded by a saved `evented: <tip>` key. Alternatively, keep the design, and show `ticket: the create result is not known` in the drawer and in the event. Add a unit test: a crash after the record, then the next tick finds the ticket through its marker and sends one event.

4. [Edge case / existing test] No commit lies between the green tip and the red tip, and the plan does not say what happens then. — When the last green tip equals the red tip (▶ Run now on the same tip, or a load failure), `rev-list --first-parent --reverse green..tip` gives an empty list: `n = 0`, `bisectNext(0, 0)` gives null, and "the culprit is `C[hi]`" (step 3, line 135) is `C[0]`, the green tip itself, or undefined. The existing test `notifications: green → red → red …` (`branch-suite.test.mjs:529-544`) does exactly this: G then R, both at tip `A` (`setup()` defaults `tips.main = A`, and the fake git answers `ok('')` for `rev-list`, line 71). It also expects the exact message `'1 fail: test/a.test.mjs:12'` (line 538). — Fix: in step 3, `n === 0` → no run, `culpritReason: 'the red tip is the last green tip <sha7>: no merge to search'`, `culprit: []`. Add it to the unit tests. Name `branch-suite.test.mjs:529-544` in Tests: that case must keep its message with no `· likely PR`.

5. [Owner decision 3A / conductor] The conductor has no rule for `suite-red`, and its intro tells it to act on tickets named in events. — `introText()` (`features/conductor/conductor.mjs:405`) says: "A lead-reply or run event can name tickets created. … send that project the plan request …". Line 400 says "Act on your own …". The `suite-red` line names `ticket example/acme-web#52`. The plan relies only on the text `(report only: not planned)` at the end of the line (line 36). The "not planned" behaviour that the plan cites (`docs/plans-dashboard.md:826`) is wired only for `po-answer` lines (`conductor.mjs:406`). 3A says "Nothing is planned or launched without the owner" (parent line 19). — Fix: add one sentence to `introText()`, for example "A suite red or suite green line is a report: put it into your owner message as not planned; never send a plan request, push or launch for it", with its doc comment. Add a test in `conductor-pure-conductor.test.mjs` that checks the sentence, and a line in `docs/plans-dashboard.md`, "The conductor".

6. [Owner decisions / scope] The plan takes the parent's open decision and changes the parent's item text. — The committed parent (`git diff HEAD` of `.plans/20261213-123700-batched-full-suite-parent.md`) lists under Open decisions "Plan 4: the ticket text and whether the group's conductor gets an event for a red branch". Its item 4 says "writes one follow-up ticket per red tip". The plan decides both under "Decisions taken for the owner" (lines 34-44), changes "per red tip" to "per turn to red" (line 39), and the working-copy edit of the parent sets Open decisions to "None". Root `AGENTS.md`, Plans: "When a plan needs an owner decision, do not guess. Write the question down …". 3A (parent line 19) says that a ticket is written, not its text, and not whether the conductor gets an event. — Fix: get the owner's explicit yes on the three choices (conductor event yes; ticket text; one ticket per turn to red) before the launch, and record it in Context as `owner, <date>`. Or move them to `## Questions for the owner`. The recommendations themselves look sound.

### Non-blocking concerns

1. [File size] `branch-suite.test.mjs` can go over about 800 lines. — `wc -l` gives 780. The harness that moves out is about 100 lines (13-114). The 8 new cases (plan lines 176-183) add about 120-160 lines, so the file ends at about 800-840 (`apps/dashboard/AGENTS.md:18`). `branch-suite.mjs` (579 lines, about +50) and `conductor.mjs` (730 lines, about +8) stay under the limit. — Suggestion: put the new runner cases in a new `branch-suite-culprit.test.mjs` that imports the harness, and add it to How to verify.

2. [Test quality] The bisect test cannot tell a bisect from a linear search. — With 3 merges and the second one broken, a forward linear search runs C1 and then C2: 2 runs, in the same order as the bisect (plan line 163). So the claim "would fail with a linear search (3 runs)" is false. — Suggestion: use 8 merges with C6 broken, and expect exactly the runs `[C4, C6, C5]` (a linear search runs 6). Keep the 3-merge case for the PR number.

3. [Wiring] `culprit.mjs` needs constants that `branch-suite.mjs` does not export, and the plan's signature is incomplete. — `CHECK_SLOT` and `ONE_MS` are private constants of `branch-suite.mjs:20,30`. An import from `branch-suite.mjs` would make a cycle, because `branch-suite.mjs` imports `culprit.mjs`. Also, `culpritSearch({ ctx, wt, out, child, checkout, install, green, tip, failed, flakyOut })` (line 133) has no `proj`, `repo` or `branch`, but `prOf(ctx, proj, repo, …)` and the reason `no green run of <branch>` need them. — Suggestion: move the two constants to `branch-suite-core.mjs` (or pass them in), add `proj`, `repo` and `branch` to the signature, and name all of this in Wiring.

4. [Docs] Step 12 would write a wrong roadmap line. — `docs/roadmap.md:42` says "Four plans; plan 1 … is written; plans 2 to 4 are not written yet". The parent now has items 1, 1b, 2 (merged as #289), 2b, 3, 4, 5 and 6, and plan 3 (`merge-back-suite-hold`) changes the same line. "Plans 1 and 4 written" (line 149) is not the current state. — Suggestion: write the full current state, from the parent list, at the time of the run.

5. [Reference implementation] The gh result shape and the label failure differ from the reference, and the plan does not say so. — `gh()` gives `{ ok: true, out }` or `{ ok: false, output }` (`routes/gh-lists.mjs:16-25`). Step 4 says "the last output line … else `ghProblem(output)`" and does not separate the two cases, as `ask-po.mjs:319-333` does (`!c.ok` → `ghProblem(c.output)`; `ok` with no URL → `gh gave no issue URL`). Also, phase-ship-finish 7.5.3 stops on a label error other than "already exists", but the plan ignores every label error, and this is not under Deviations. Also, check the `findTicket()` URL against the same issue URL pattern before it goes into an `href`.

6. [Restart recovery] A restart during the culprit phase can leave a git checkout running. — `checkoutAt()` runs git through `ctx.gitIn`, which has no PID record. `setupFresh()` protects only phase `setup` (`branch-suite.mjs:195-198`). A restart during a culprit checkout saves `stopped` at once, and then a ▶ Run now can stop with "has a left index.lock". — Suggestion: set phase `setup` around `checkoutAt()`, or let `setupFresh()` also cover `culprit`.

7. [Old data] `recover()` can lose the green tip of an old entry. — When `recover()` (`branch-suite.mjs:477-483`) runs on a plan-1 entry `{ result: 'green', tip: A }` that has no `green` field, it saves `result: 'stopped'`, so the step 2 rule cannot find `A` any more. — Suggestion: let `recover()` set `green` with the same rule.

8. [UI] The plan does not say what a green or stopped row shows. — Step 5 keeps `culprit` and `ticket` for `stopped`, and step 6 keeps `ticket` after green. Step 9 does not say whether such a row shows the ticket link. Define it, for example: a ticket link on a green row only when the row's `noted` turn is the ticket's turn.

9. [Contracts] The culprit `title` is the commit subject, not the PR title. — For a merge commit the subject is `Merge pull request #41 from …`, not `Invoice filter` (Goal line 21). Align the example, or read the PR title in `prOf()`.

10. [Edge case] The culprit search has no time limit. — It can take up to 3 files × log2(n) one-file runs × `ONE_MS` (1 hour), plus installs, while it holds the only suite job. Suggestion: a total limit (for example `CULPRIT_MS`) that ends the search with a reason.

11. [Tests] The needs list check does not get the new keys. — `routes-test-line.test.mjs:70-71` lists the required keys of `TEST_LINE_NEEDS`. Add `gh`, `ghProblem`, `addEvents` and `repoOf` there too.

12. [Headless allow rule] The browser test command can miss its allow rule. — With a throwaway `HOME`, write `DASH_PORT=<port>` first, so that the command matches `RUN_EXTRA_ALLOW` `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)` (`.claude/scripts/auto-pipeline.sh:81`). A command that starts with `HOME=…` has no allow rule.

13. [Clarity] Step 5 contradicts itself. — It says "red writes `culprit: []`" and also "a red after red keeps the old `culprit` and `ticket`". Write it as: a red with `change === 'red'` writes the search result; a red with no change keeps the old values; green and flaky write `[]` and null; stopped and skipped keep the old values.

### Edge cases the plan should address

- The red tip equals the last green tip (no commit in `green..tip`). This is blocking issue 4.
- A restart after the ticket record and before the URL or the event. This is blocking issue 3.
- A `gh issue create` that times out after 30 s (`gh-lists.mjs:19`) but created the issue. The entry gets `the create failed`, and no later step checks the marker, so the owner can get no link while an issue exists.
- More than 100 `from-pipeline` issues, so the marker falls off the first page. `findTicket()` then gives "not known" and no create. Say so in the reason text.
- A test file that was renamed between the green tip and the red tip. It is missing at the old commits, so it counts as a pass and the search names the rename commit. Name this limit in the docs bullet.
- Two branches of one project (`main` and `sprint/x`) that turn red together. There are two tickets, and the markers are different (branch in the marker). A test should confirm that the second ticket does not reuse the first one.
- A project with no group. The event goes to `events.jsonl` only (`watcher-notify.mjs:100`). This is covered by the Deviations line; a test should check it.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (the harness `issuesUrl` form, the `redact()` scope and the non-exported `CHECK_SLOT`/`ONE_MS` are wrong)
- [ ] Reference implementation mirrored, deviations justified (the gh result shape and the label error rule differ from the reference with no stated reason)
- [x] Breaking changes for changed symbols listed (consumer search done: `TEST_LINE_NEEDS` is used by `features/index.mjs:41` and `routes-test-line.test.mjs`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered), apart from the constants of non-blocking concern 3
- [ ] Scope stays inside the goal; no open decision is taken silently (blocking issue 6)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; `GET /api/suite` only gets additive fields)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [ ] Public repo: no private data respected (blocking issue 2: no path scrub)
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected (but see non-blocking concern 2 and blocking issue 3)
- [x] Docs: current state only respected (but see non-blocking concern 4)
- [x] Contracts respected (no contract source)
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run

```
Update the plan at .plans/20261213-224917-suite-culprit-ticket.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 11 (and in any fake project of culprit.test.mjs), use issuesUrl 'https://github.com/example/acme-web/issues/' with the trailing slash. repoOf() matches only that form. (evidence: apps/dashboard/core/groups.mjs:7, apps/dashboard/routes/registry.mjs:29)
2. Name a path scrub in step 1 (for example noPaths() in culprit-core.mjs: os.homedir(), /Users/<name>/ and /home/<name>/ become ~). Apply noPaths(redact(value)) to each value of the ticket title and body, never redact() to the whole body (redact() cuts at 500 characters and would drop the marker line). Add a test: a body longer than 500 characters still ends with the exact marker line. (evidence: apps/dashboard/core/watch.mjs:269-276)
3. Make the ticket and event recovery reachable. After a restart between the { tip, at } record and the URL or the event, a later run is red→red (noteChange gives null), so suiteTicket()/findTicket() never run again. Add a catch-up step: in the next suiteTick() or runJob(), an entry with noted 'red' and a missing ticket, or { tip, at } with no url or error, runs suiteTicket() (the findTicket path), and the suite-red event goes once (guarded by a saved evented tip). Add a unit test for it. If you keep the design instead, show "ticket: the create result is not known" in the drawer. (evidence: apps/dashboard/features/test-line/branch-suite-core.mjs:99-103, branch-suite.mjs:426-437)
4. Define the empty history case: rev-list green..tip gives no commit (the red tip equals the last green tip) → no run, culprit [], culpritReason 'the red tip is the last green tip <sha7>: no merge to search'. Add a unit test. Name branch-suite.test.mjs:529-544 under Tests: it runs G then R at the same tip A and must keep the message '1 fail: test/a.test.mjs:12'. (evidence: apps/dashboard/features/test-line/branch-suite.test.mjs:71,529-544)
5. Add one sentence to introText() of features/conductor/conductor.mjs: a suite red or suite green line is a report; put it into the owner message as not planned; never send a plan request, push or launch for it. Add a test of this sentence in conductor-pure-conductor.test.mjs and a line in docs/plans-dashboard.md "The conductor". The intro today tells the conductor to plan tickets named in events. (evidence: apps/dashboard/features/conductor/conductor.mjs:400,405)
6. Get the owner's explicit yes for the three choices under "Decisions taken for the owner" (conductor event; ticket text; one ticket per turn to red instead of per red tip), and record it as owner, <date> in Context. Or move them to ## Questions for the owner. The committed parent lists them as open, and its item 4 says per red tip. (evidence: git diff HEAD .plans/20261213-123700-batched-full-suite-parent.md, plan lines 34-44)

SHOULD FIX:
1. Put the new runner cases into a new test file (for example branch-suite-culprit.test.mjs), add it to How to verify, and keep branch-suite.test.mjs under about 800 lines (780 today). (evidence: apps/dashboard/AGENTS.md:18)
2. Make the bisect test tell a bisect from a linear search: 8 merges with C6 broken, expect exactly the runs [C4, C6, C5]. With 3 merges a linear search also runs 2 times. (evidence: plan line 163)
3. Move CHECK_SLOT and ONE_MS to branch-suite-core.mjs (or pass them in) to avoid an import cycle, add proj, repo and branch to the culpritSearch() signature, and name this in Wiring. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:20,30)
4. In step 12, write the full current state of the docs/roadmap.md "Batched full suite" line (items 1, 1b, 2 merged, 2b, 3, 4, 5, 6), not "plans 1 and 4 written". (evidence: docs/roadmap.md:42)
5. In step 4, mirror ask-po.mjs: !r.ok → 'the create failed: ' + ghProblem(r.output); ok with no URL → 'gh gave no issue URL'. List under Deviations that a label error does not stop the create. Check the findTicket() URL against the issue URL pattern. (evidence: apps/dashboard/features/conductor/ask-po.mjs:319-333, apps/dashboard/routes/gh-lists.mjs:16-27)
6. Keep phase 'setup' while checkoutAt() runs (or let setupFresh() also cover 'culprit'), so that a restart does not race a running git checkout. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:195-198)
7. Let recover() set the green field with the step 2 rule, so that a plan-1 entry keeps its green tip. (evidence: apps/dashboard/features/test-line/branch-suite.mjs:477-483)
8. Say in step 9 whether a green or stopped row shows the culprit and the ticket.
9. Align the Goal example title with the commit subject, or read the PR title in prOf().
10. Add a total time limit to the culprit search (for example CULPRIT_MS).
11. Add gh, ghProblem, addEvents and repoOf to the needs list check in routes-test-line.test.mjs:70-71.
12. In the Browser test, start the test dashboard command with DASH_PORT= before HOME=, so that it matches the run allow rule. (evidence: .claude/scripts/auto-pipeline.sh:81)
13. Remove the contradiction in step 5 about which results write culprit [] and which keep the old values.

ADD THESE EDGE CASES:
- gh issue create times out after it created the issue: the entry says "create failed" and no step checks the marker.
- More than 100 from-pipeline issues: the marker is not on the first page; say so in the reason.
- A test file renamed since the green tip counts as a pass at the old commits; name this limit in the docs.
- main and sprint/x of one project turn red together: two tickets with different markers.
- A project with no group: the event goes only to events.jsonl.

Do not change anything the validation did not flag.
```
