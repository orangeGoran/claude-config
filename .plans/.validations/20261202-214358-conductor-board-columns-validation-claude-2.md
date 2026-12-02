**Validation round:** 2

## Plan validation: 20261202-214358-conductor-board-columns.md

**Verdict:** APPROVE WITH CHANGES

Round 1 fixes checked: the cache now holds only the parsed `gh` result under `<group>|<board>|<column>` (D5, Step 3, two tests); `allProjects().filter(...)` matches `conductorState()` (3b branch `server.mjs:1724`); `dash: <status> <error>` matches `call()` (3b branch `dash.mjs` `fail(res.status + ' ' + err)`); `alsoIn.maybe` runs through D4, Step 1, Step 3, `boardLine()` and the tests; `PR_TTL` exists (3b branch `server.mjs:2183`). These are consistent across sections. Two new problems are in the end-to-end fixtures. With them as written, every board case gets 409, and the cache makes the scope case pass or fail by test order.

### Blocking issues
- [Tests / fixtures] The `world()` repos have no git remote, so `issuesUrl` is `''` for every member. `readBoard()` then gives 409 `no GitHub repo in <g>` for each e2e case. — 3b branch `apps/dashboard/test/conductor.test.mjs:541-550` (`world()` only does `mkdirSync(path.join(root, '.plans'))` and `register(...)`, with no `git init` and no `remote add`); `server.mjs:210-217` (`issuesUrlFor()` reads `git remote get-url origin`, else `''`). — "Columns and items", "Column spelling", "Cache", "Bare ref", "Board change", the scope case and "Board option with `"`" all expect exit 0 or a 400/502, but all of them get `dash: 409 no GitHub repo in cd-bd`. — Fix: in the Tests intro, say that the board cases use a world whose repos are git repos with a GitHub origin: `git init -q` and `git remote add origin https://github.com/example/<name>.git` before `register()`. This is the pattern of `makeRepo()` in 3b `apps/dashboard/test/watcher.test.mjs:175`. Add it as an option of `world()` (for example `{ github: true }`), so the 3a/3b cases do not change. `issuesCache` is set per root at the first resolve, so the remote must exist before `register()`.
- [Tests / cache isolation] All the e2e cases use the same group `cd-bd`, and so the same cache key `cd-bd|example/1|ready` and the same fake `gh` log file, inside the 60 s TTL. — plan "End-to-end tests" (all cases name `cd-bd`); D5 (60 s cache, a failed read is not cached). — When a case already read `cd-bd|example/1|ready` less than 60 s ago, the scope case ("the fake `gh` failing … → `dash: 502 …`") gets the cached answer, exits 0 and never reads the `fail` file. The "Cache" case ("one `item-list` call in the log") and the "Cache keeps overlaps live" case count calls in a log that earlier cases already filled. — Fix: give each case that checks a `gh` call count or a failure its own group (its own `world()`, for example `cd-bd1` … `cd-bd6`), or say exactly which column or board each case reads so that its key is cold. For the scope case, use a fresh group or a column that no earlier case read.

### Non-blocking concerns
- [Parent consistency] Step 7 updates the struck-through decision of the orchestrator parent. It does not update the conductor parent, which still says the opposite: `.plans/20261129-172836-conductor-parent.md:36` "no priority columns or labels per project; the order comes from the owner's pasted request" and `:42` "~~3c: … named priority columns or labels …~~ Decided in plan 3c (D1): no". — Suggestion: in Step 7, also add one sentence to entry 3 (line 36) and to the struck-through decision (line 42): "Changed 2026-12-02 (owner, B): plan 3c-2 lets a sprint take its tickets from a column of the group's board."
- [D4 / Step 3 `maybe`] `sprintOverlaps()` gives `sprints: [{ name, status }]` with no "may be" flag (3c `.plans/20261130-150001-conductor-sprints.md:60`, test `:195`). Step 3 says only "then `maybe` per D4". — Suggestion: write the expression out, for example `maybe = !others.find((o) => o.name === s.name).tickets.some((t) => t.ref.toLowerCase() === ref)`, so the implementer does not change 3c's return shape.
- [Edge: `parseRef` null] `overlapsOf` calls `sprintOverlaps('', [parseRef(ref)], others)`. 3c `parseRef()` (3c `:165`) does not state which characters it accepts in `owner/repo`. A GitHub repo name with `.` or `_` can give null, and then `sprintOverlaps` reads `null.ref` and the whole board read fails with 500. — Suggestion: `const r = parseRef(ref); if (!r) return [];`, and add a unit or e2e case with a repo such as `example/acme.web`.
- [Unverified gh fact] Context shows the item-list shape `{ id, status, title, labels, assignees, repository, content }` with no `priority` or `size`. D4 says that `gh` gives each field under its lower-case name. `gh project item-list --help` has a `--field <name>` flag to "show as an extra column". — Not verified here, and it was not shown in the 2026-12-02 check as written. Suggestion: Step 0 or the browser test confirms `priority` and `size` in the real JSON. If they are missing, add `--field Priority --field Size` to `boardArgs()`.
- [Dead check] "checked again on the board's own spelling of the column" can never trigger. The match is case-insensitive equality, so a board option with `"` matches only an input that has `"` too, and the first check refuses that input. The "Board option with `"`" test passes through the first check only. — Suggestion: keep the check as defence or drop it, but do not claim that the test covers it.
- [Coverage] 409 `no GitHub repo in <g>` (Contracts) has no e2e case. — Suggestion: add it with the plain `world()` (no remote). With the fixture fix above, this case is free.
- [Edge: missing root] The first member with an `issuesUrl` is the `gh()` folder. A registry root that was deleted makes `execFile` fail with ENOENT, and `ghProblem()` then says "gh is not installed" (3b `server.mjs:2213`). — Suggestion: take the first member whose root exists, or accept the text and document it.

### Edge cases the plan should address
- A repo name that `parseRef()` refuses (`.`/`_` in the name). One bad item must not fail the whole read.
- A deleted project root as the `gh` folder (misleading "gh is not installed").
- A scope error text from `gh` that names neither `read:project` nor `scope` (the scope regex in Step 3 is loose: "`project` and `scope`"). Pin the regex in a unit test with the real message.

### Checklist
- [x] All referenced files, lines, sections and symbols exist as stated (3b symbols checked on `origin/auto/20261130-130001-conductor-lead-chats`; 3c symbols checked against the 3c plan text)
- [x] Reference implementation mirrored, deviations justified
- [x] Breaking changes for changed symbols listed (consumer search done: `conductorSettings` deepEqual at 3b `conductor.test.mjs` "conductorSettings: defaults…", `POST /api/conductor` answer at 3b `server.mjs:6138`, `dash rounds`)
- [x] Wiring & registration matches the code (declared, exported, imported, registered)
- [x] Scope stays inside the goal; no open decision is taken silently (the owner's decision "B" is recorded in 3c `:37`)
- [ ] Tests cover success / validation error / 401-403 / 404 / another scope per endpoint (the fixtures cannot reach success, see Blocking; 409 `no GitHub repo` is missing)
- [x] Restart after dashboard changes respected
- [x] No npm dependencies respected
- [x] Public repo: no private data respected
- [x] Global rules affect every project respected
- [x] Never stop processes by name respected
- [x] Tests for logic changes respected
- [x] Docs: current state only respected
- [x] Contracts respected
- [x] "How to verify" commands are real and can fail (`changelog-validate.mjs` exists; the `grep` line alone cannot fail in a useful way)

```
Update the plan at .plans/20261202-214358-conductor-board-columns.md. A validation found the issues below. Fix every blocking item and keep the same sections.

BLOCKING:
1. In the Tests intro, state that the board e2e cases use a world whose two repos are git repos with a GitHub origin (`git init -q`, `git remote add origin https://github.com/example/<name>.git`, before `register()`, as makeRepo() in watcher.test.mjs does), added as an option of world() so that the 3a/3b cases stay as they are. Without it, issuesUrl is '' and every case gets 409 `no GitHub repo`. (evidence: 3b branch apps/dashboard/test/conductor.test.mjs:541-550; apps/dashboard/server.mjs:210-217; 3b branch apps/dashboard/test/watcher.test.mjs:175)
2. Give each e2e case that counts fake gh calls or expects a gh failure its own group (its own world(), its own cache key and its own gh log), or name a cold column or board per case. With one shared `cd-bd` group in the 60 s TTL, the scope case gets a cached answer (exit 0, not 502), and the "one item-list call" counts include the calls of earlier cases. (evidence: plan End-to-end tests; plan D5)

SHOULD FIX:
1. In Step 7, also update the conductor parent: entry 3 and the struck-through 3c open decision still say "no priority columns" and "Decided in plan 3c (D1): no". Add that the owner changed it on 2026-12-02 and that plan 3c-2 reads a board column. (evidence: .plans/20261129-172836-conductor-parent.md:36, :42)
2. In Step 3, write out how `maybe` is computed from `others` (for example `!other.tickets.some((t) => t.ref.toLowerCase() === ref)`), because sprintOverlaps() gives only { name, status }. (evidence: .plans/20261130-150001-conductor-sprints.md:60, :195)
3. Guard `parseRef(ref)` null in overlapsOf (alsoIn []), and test a repo name with `.` or `_`. (evidence: plan Step 3; 3c :165)
4. Confirm in Step 0 or in the browser test that the real `gh project item-list --format json` items carry `priority` and `size`. If they do not, add `--field Priority --field Size` to boardArgs(). (evidence: plan Context; `gh project item-list --help` `--field`)
5. Add an e2e case for 409 `no GitHub repo in <g>` (plain world() with no remote).
6. Do not claim that the "Board option with \"" test covers the board-spelling check: case-insensitive equality makes that check unreachable. Keep it as defence or drop it. (evidence: plan Contracts, Step 3, Tests)

ADD THESE EDGE CASES:
- A repo name that parseRef() refuses must not fail the whole board read.
- A deleted project root as the gh folder (ghProblem says "gh is not installed").
- Pin the scope-error regex with the real gh message in a unit test.

Do not change anything the validation did not flag.
```

.plans/.validations/20261202-214358-conductor-board-columns-validation-claude-2.md
