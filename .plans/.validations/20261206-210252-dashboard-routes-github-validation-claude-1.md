**Validation round:** 1

## Plan validation: 20261206-210252-dashboard-routes-github.md

**Verdict:** APPROVE WITH CHANGES

TLDR: The plan is mostly correct. Every server name that the moved code reads is in `GITHUB_NEEDS`, no moved function has a caller left in `server.mjs`, the readers that stay do have other callers, and every named test exists. Two items are blocking. (1) Step 6 deletes `localLocks`, which the plan keeps as a `CTX` key and which the chats and the PR update still read. (2) The new source-text test as written ("no `path: '/api/pr`") also matches the `/api/project-chat` rows that stay, so it fails on correct code.

### Blocking issues

- [Discrepancy / Wiring] Step 6 deletes `localLocks`, but the plan keeps it in `server.mjs` and in `CTX`. — Plan line 131: "in `// ---------- local changes: …`: everything except `gitRaw`, `SHA` and `pipelineBase`", and the new head comment names only those three. `apps/dashboard/server.mjs:5225-5226` (`// a plan whose Push or Discard runs now…` / `const localLocks = new Set();`) is inside that section. Other callers: `server.mjs:3921` (`prUpdateBusy`: `localLocks.has(key)`) and `server.mjs:6304` (chat send: `if (localLocks.has(key) || prUpdateHeld(proj, slug))`). Plan lines 17, 47, 105 and 126 keep `localLocks` as a server name and a `CTX` key, and the Breaking changes list (line 110) does not name it. — If step 6 is followed literally, `CTX` throws a ReferenceError at startup and the server does not start. If only the declaration is kept, the head comment is still wrong. — Fix: in step 6, keep `localLocks` and its comment line ("everything except `gitRaw`, `SHA`, `localLocks` and `pipelineBase`"). Add `localLocks` to the new head comment (for example "…the SHA form, the Push/Discard lock set and the run base…"). Add `localLocks` to the load-order sentence of Wiring.
- [Tests] The new source-text case cannot pass on correct code. — Plan line 158: "no `path: '/api/pr`, no `path: '/api/local`". `apps/dashboard/server.mjs:8107` `path: '/api/project-chat'` and `server.mjs:8112` `path: '/api/project-chat/archive'` stay in `server.mjs` (they belong to plan 3e). A prefix check for `path: '/api/pr` matches both. — Step 8 ("Every existing test passes") then fails, and the run stops, or someone weakens the test. — Fix: name the twelve exact paths with their closing quote (`path: '/api/pr'`, `path: '/api/pr-diff'`, `path: '/api/pr-image'`, `path: '/api/pr-file'`, `path: '/api/pr-refresh'`, `path: '/api/pr-action'`, `path: '/api/local'`, `path: '/api/local-file'`, `path: '/api/local-push'`, `path: '/api/local-discard'`, `path: '/api/board'`, `path: '/api/questions/trusted'`), or use the regex `/path: '\/api\/(pr|local)(-[a-z]+)?'/`.

### Non-blocking concerns

- [Tests] The board unit test gives sprint tickets in a form that `sprintOverlaps()` does not read. — Plan line 149: `sprintsLoad: (g) => [{ …, sprint: { status: 'active', tickets: ['acme/acme-api#42'] } }]`. `readBoard()` passes `s.sprint.tickets` to `sprintOverlaps()` (`server.mjs:3044-3049`). That function compares `refKey(u)` and `u.number` of each ticket (`apps/dashboard/sprints.mjs:355-357`, `refKey` at `sprints.mjs:63`). Those need parsed objects `{ ref, repo, number }` (what `parseSprint` gives, `sprints.mjs:70`). A string gives `#undefined`, so `alsoIn` stays empty and the case fails. The plan's line "use the form they accept" partly covers this, but the example is wrong. — Suggestion: write the tickets as `[parseRef('acme/acme-api#42')]`, or as `{ ref: 'acme/acme-api#42', repo: 'acme/acme-api', number: 42 }`.
- [Docs: current state only / consistency sweep] Two pure-helper headers will name a `server.mjs` section that no longer exists. — `apps/dashboard/board.mjs:1` "(server.mjs, section \"board\")" (this plan deletes the whole board section), and `apps/dashboard/pr-images.mjs:1` "server.mjs `/api/pr-image`" (the row moves). Plans 2 and 3a update the header of `fleet.mjs` and `sprints.mjs` for the same reason. `questions.mjs:1` stays true. — Suggestion: change both headers to `routes/github.mjs`, and add both files to Affected files.
- [Parent plan] The `Waits for` line goes against the parent's ordering rule, and the plan does not say why. — `.plans/20261205-210714-dashboard-split-parent.md:30`: "Each waits for plan 2 (it uses its context), not for the other child plans". Plan line 7 waits for 3a. The dependency is real (`sprintsLoad` wraps `sprints.load` of 3a). — Suggestion: add one Decisions line that names the deviation and its reason (the `sprintsLoad` key needs `const sprints` of 3a; without 3a, the key would be `loadSprints`). Or add that exception to the parent's item 3b line.
- [Tests] The two new cross-site asserts cannot fail because of this move. — Plan line 161. `crossSiteReason()` runs before `findRoute()` (`server.mjs:8239-8249`), so `raw('POST', '/api/pr-action', h, '{}')` gives 403 on the old and the new code. They are only regression guards; they are fine, but they do not prove anything about the move. Line 158's source-text case is the test that fails on the old code.
- [Commands / Browser test] Some browser-test commands have no allow rule in the files I can read. — `cp -R`, `git worktree add` (old code), `kill <pid>`, and a server start whose first word is not `DASH_PORT=` (plan line 183 starts with `DASH_NO_SUMMARY=1 …`, and the old code runs from another path) are not in `.claude/settings.json:4-49`, `RUN_EXTRA_ALLOW` (`.claude/scripts/auto-pipeline.sh:71`: `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`) or `write_run_settings()` (`auto-pipeline.sh:322-330`). Plan 1's run passed the same compare (`.plans/auto-runs/20261205-210714-dashboard-route-table.md:25,122`, old code from `git archive`), so `.claude/settings.local.json` or the owner settings may allow these. I cannot read those files: not verified. — Suggestion: put `DASH_PORT=<port>` first in the start command, and take the old code with `git archive`, as plan 1 did.
- [Breaking changes] The claim about `skills/bootstrap-project/scripts/verify.mjs` (a local `localPush`) is not verified; I did not open that file. Its name is a different symbol in any case, so this changes nothing.

### Edge cases the plan should address

- `localLocks` shared state across the module and the server: a Push from `routes/github.mjs` must still block a chat turn (`server.mjs:6304`) and a PR update (`server.mjs:3921`). The existing watcher test "PR update: a PR closed during the update…" covers only the other direction (`prUpdateHeld` blocks Push and Discard). One unit case would close the gap: `localPush` with `localLocks` holding the key gives "A Push, Discard or PR update is running…" and no git call.
- The browser test's Discard runs `git reset --hard` and `git clean -fd` in a fixture worktree. The `/api/state` root check must happen before that click, on both dashboards. The plan says so in general; name it next to the Discard click.
- A `git worktree add` for the old code registers that worktree in the main checkout. When the browser test ends, it must be removed, or the dashboard's worktrees section of this repo lists it. Using `git archive` avoids this.

### Checklist
- [ ] All referenced files, lines, sections and symbols exist as stated (the `localLocks` deletion in step 6 conflicts with the plan's own key list)
- [x] Reference implementation mirrored, deviations justified (plans 2 and 3a as context; the `sprintsLoad` and `taskLines` deviations have reasons)
- [x] Breaking changes for changed symbols listed (consumer search done: `taskLines` and the Push/Discard rows in `dashboard.test.mjs:2211-2223, 6064-6068`; `PR_JQ`/`refreshPrList` at `dashboard.test.mjs:4337-4338` stay true; no other test file reads `server.mjs` source)
- [x] Wiring & registration matches the code (27 keys = 8 from plans 2/3a + 19 new; all declared before `ROUTES` at `server.mjs:7742`; no overlap with plan 2 or 3a keys)
- [ ] Scope stays inside the goal; no open decision is taken silently (Waits-for vs the parent rule is not explained)
- [x] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (no new endpoint; existing HTTP tests named and found: `dashboard.test.mjs:2689, 2748, 2829, 3012, 3053, 3103, 2200`; `conductor.test.mjs` nine "e2e: dash board:" tests plus `:3004`; `watcher.test.mjs:2761, 3300`)
- [x] Restart after dashboard changes respected (Open items plus changelog; the current `npm run restart` text)
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [ ] Docs: current state only respected (the `board.mjs:1` and `pr-images.mjs:1` headers)
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail, and each has an allow rule for a headless run (`node --test*`, `grep *`, `node .claude/scripts/changelog-validate.mjs*`, `npm test*` in `.claude/settings.json`; no deny rule matches). The browser-test commands are a separate concern (above).

Verified points (no finding):
- Every server name read by the moved code (`server.mjs:2747-2774, 2968-3052, 3165-3180, 3212-3398, 5197-5357` and the twelve rows at `:7884, 7908-7956, 8098, 8217-8229`) is in `GITHUB_NEEDS` or is a module import (`repoOf`, `checkLogins`, `parseRef`, `sprintOverlaps`, board and pr-images helpers, `createHash`, the fs functions, `execFile`).
- The readers that stay have other callers: `gh` (`listPrs`, triage, questions, `:4062`), `ghProblem` (`:2805, 2831, 3680, 3720, 4062`), `gitRaw` (`:3125, 3706, 3774, 7376`), `SHA` (`:3945`), `pipelineBase` (`:4371, 7105, 7143, 7253, 7336`), `pullRoot` (`:4263`), `refreshPrList` (`:4237, 4538, 7455`), `prsFor` (`:670, 846, 2842`), `extWorktree` (`:1669`), `buttonMerged` (`:4261, 4527`).
- After plan 3a, `parseRef` and `sprintOverlaps` are used only by `readBoard` (the other uses at `:2076, 2149` move with 3a), so step 7's import removal is right when its grep check runs.
- The `row()` cut at `}) },` still works for the moved `ctx.planPost(...)` rows, and `await localPush(proj, b.slug, b)` stays the same text.

```
Update the plan at .plans/20261206-210252-dashboard-routes-github.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In step 6, keep `localLocks` (and its comment line "a plan whose Push or Discard runs now…") in server.mjs: change "everything except `gitRaw`, `SHA` and `pipelineBase`" to "everything except `gitRaw`, `SHA`, `localLocks` and `pipelineBase`", and name the lock set in the new section head comment. Add `localLocks` to the load-order sentence of Wiring & registration. (evidence: apps/dashboard/server.mjs:5225-5226; other readers server.mjs:3921 and server.mjs:6304; plan lines 47, 126, 131)
2. In Tests → End-to-end tests, the new source-text case: replace the prefix checks "no `path: '/api/pr`" and "no `path: '/api/local`" with the twelve exact paths with their closing quote, or the regex /path: '\/api\/(pr|local)(-[a-z]+)?'/. The prefix also matches the `/api/project-chat` rows that stay. (evidence: apps/dashboard/server.mjs:8107, 8112; plan line 158)

SHOULD FIX:
1. In the board unit case, give the sprint tickets as parsed refs (`[parseRef('acme/acme-api#42')]` or `{ ref, repo, number }`), not as strings; sprintOverlaps() reads `.repo` and `.number`. (evidence: apps/dashboard/sprints.mjs:355-357, 63; plan line 149)
2. Change the header comments of apps/dashboard/board.mjs ("server.mjs, section \"board\"") and apps/dashboard/pr-images.mjs ("server.mjs `/api/pr-image`") to name routes/github.mjs, and add both files to Affected files, as plans 2 and 3a do for fleet.mjs and sprints.mjs. (evidence: board.mjs:1, pr-images.mjs:1)
3. Add one Decisions line that explains why this plan waits for plan 3a, against the parent rule "Each waits for plan 2 …, not for the other child plans" (the `sprintsLoad` key needs `const sprints` of 3a), or add that exception to the parent's item 3b line. (evidence: .plans/20261205-210714-dashboard-split-parent.md:30; plan line 7)
4. In the Browser test, start each dashboard with `DASH_PORT=<port>` as the first word (the allow rule is `Bash(DASH_PORT=* node apps/dashboard/server.mjs*)`), and take the old code with `git archive` as plan 1 did, not with `git worktree add`. (evidence: .claude/scripts/auto-pipeline.sh:71; .plans/auto-runs/20261205-210714-dashboard-route-table.md:122)

ADD THESE EDGE CASES:
- A unit case: `localPush` when `localLocks` already holds `<project>/<slug>` gives "A Push, Discard or PR update is running in this plan already." and makes no git call (proves the shared lock set crosses the module boundary).
- Browser test: check the /api/state roots of each dashboard right before the Discard click (it runs git reset --hard and git clean -fd).
- Browser test: when old code comes from a git worktree, remove that worktree at the end, so the worktrees section of this repo does not list it.

Do not change anything the validation did not flag.
```
